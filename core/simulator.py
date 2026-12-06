"""Simulateur entreprise : projection annuelle avec et sans EcoPilot."""
from __future__ import annotations

import pandas as pd

from . import config
from .router import route
from .topology import ORIGINS, expand_paths


# Résultat par requête d'une cellule (tâche, longueur) : ne dépend ni du volume ni des parts du mélange.
# Mis en cache : changer le volume ou la répartition ne relance pas le routage (≈ 12 s sur un petit serveur).
_CELLS: dict[tuple, dict | None] = {}
_CELLS_MAX = 512


def _cell(catalog: pd.DataFrame, task: str, length: str, lang: str, origin: str, zone: str, prefs: dict) -> dict | None:
    key = (id(catalog), task, length, lang, origin, zone, tuple(sorted(prefs.items())))
    if key in _CELLS:
        return _CELLS[key]
    try:
        r = route(catalog, task, length=length, lang=lang, **prefs)
    except ValueError:
        r = None
    cell = None
    if r is not None and r.choice is not None:
        # Choix de la région (routage réseau) : meilleur chemin admissible, sinon on garde le modèle seul.
        paths = expand_paths(r, origin, zone, prefs.get("latency_budget_s", config.DEFAULT_LATENCY_BUDGET_S),
                             config.PRIORITIES[prefs.get("priority", "Équilibrée")])
        ok = paths[paths["feasible"]] if not paths.empty else paths
        net = ok.iloc[0] if not ok.empty else None
        c = r.choice
        cell = {
            "model": c["Model"], "host": c["Host"],
            "net_model": c["Model"] if net is None else net["model"],
            "net_region": "" if net is None or not net["choosable"] else f"{net['city']} ({net['provider']} {net['region']})",
            "E": float(c["E"]), "C": float(c["C"]), "W": float(c["W"]),
            "E_ref": float(r.ref_a["E"]), "C_ref": float(r.ref_a["C"]), "W_ref": float(r.ref_a["W"]),
            "E_net": float(c["E"] if net is None else net["E"]),
            "C_net": float(c["C"] if net is None else net["C"]),
            "W_net": float(c["W"] if net is None else net["W"]),
        }
    if len(_CELLS) >= _CELLS_MAX:
        _CELLS.clear()
    _CELLS[key] = cell
    return cell


def simulate(catalog: pd.DataFrame, volume_per_day: float, task_mix: dict, length_mix: dict,
             lang: str = "fr", origin: str = "tunis", zone: str = "all", **prefs) -> dict:
    """task_mix / length_mix : parts (renormalisées). Les tâches « contexte long » sont toujours en réponse longue."""
    t_total = sum(v for v in task_mix.values() if v > 0)
    l_total = sum(v for v in length_mix.values() if v > 0)
    if t_total <= 0 or l_total <= 0:
        raise ValueError("Les répartitions ne peuvent pas être nulles.")
    task_mix = {k: v / t_total for k, v in task_mix.items() if v > 0}
    length_mix = {k: v / l_total for k, v in length_mix.items() if v > 0}

    rows = []
    for task, t_share in task_mix.items():
        lengths = {"Long": 1.0} if task == "long_context" else length_mix
        for length, l_share in lengths.items():
            cell = _cell(catalog, task, length, lang, origin, zone, prefs)
            if cell is None:
                continue
            n = volume_per_day * 365 * t_share * l_share
            rows.append({
                "task": task, "length": length, "model": cell["model"], "host": cell["host"], "requests_year": n,
                "net_model": cell["net_model"], "net_region": cell["net_region"],
                **{k: n * cell[k] for k in ("E", "C", "W", "E_ref", "C_ref", "W_ref", "E_net", "C_net", "W_net")},
            })
    d = pd.DataFrame(rows)
    # Wh -> MWh, g -> t, mL -> kL : division par 1e6 dans les trois cas.
    base = {"energy_mwh": d["E_ref"].sum() / 1e6, "co2_t": d["C_ref"].sum() / 1e6, "water_kl": d["W_ref"].sum() / 1e6}
    eco = {"energy_mwh": d["E"].sum() / 1e6, "co2_t": d["C"].sum() / 1e6, "water_kl": d["W"].sum() / 1e6}
    saved = {k: base[k] - eco[k] for k in base}
    net = {"energy_mwh": d["E_net"].sum() / 1e6, "co2_t": d["C_net"].sum() / 1e6, "water_kl": d["W_net"].sum() / 1e6}
    return {
        "baseline": base,
        "ecopilot": eco,
        "saved": saved,
        "gain": {k: (saved[k] / base[k] if base[k] else 0.0) for k in base},
        "equivalences": {
            "households": saved["energy_mwh"] / config.EQUIV_HOUSEHOLD_MWH,
            "cars": saved["co2_t"] / config.EQUIV_CAR_T,
            "pools": saved["water_kl"] / config.EQUIV_POOL_KL,
            "people_water": saved["water_kl"] / config.EQUIV_DRINKING_KL,
        },
        "policy": d[["task", "length", "model", "host", "requests_year", "net_model", "net_region"]].to_dict(orient="records"),
        # Avec, en plus, le choix de la région cloud (routage réseau).
        "network": {
            "origin": origin, "origin_label": ORIGINS[origin][0], "zone": zone, **net,
            "extra_cars": (eco["co2_t"] - net["co2_t"]) / config.EQUIV_CAR_T,
            "gain": {k: (1 - net[k] / base[k] if base[k] else 0.0) for k in base},
            "extra_saved": {k: eco[k] - net[k] for k in base},
        },
        "requests_year": float(d["requests_year"].sum()),
    }
