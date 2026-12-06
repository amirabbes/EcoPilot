"""Routage « réseau » : quel modèle, ET dans quelle région cloud l'exécuter.

Le problème est vu comme un réseau télécom à deux sauts :

    utilisateur (ville)  ──lien : délai réseau──▶  région cloud  ──nœud : modèle──▶  réponse

Chaque chemin a un coût : l'impact relatif (énergie, CO₂, eau) du modèle quand il tourne dans cette
région. Le CO₂ dépend du réseau électrique local, l'énergie et l'eau du modèle et du centre de données.
Comme le routage OSPF (algorithme de Dijkstra), EcoPilot calcule le chemin de coût minimal parmi ceux
qui respectent les contraintes (qualité, délai, zone de résidence des données) : sur un graphe à deux
couches, l'énumération des chemins donne exactement le même résultat. Il propose aussi une route de
secours chez un autre fournisseur, comme un chemin disjoint en télécom.

Données de région : intensité carbone du réseau électrique (gCO₂e/kWh, émissions opérationnelles,
moyenne 2024) publiée par Google Cloud (dépôt GoogleCloudPlatform/region-carbon-info, Apache 2.0).
Les régions Azure et AWS reçoivent la valeur de la région Google située sur le même réseau électrique.
L'eau et le PUE restent ceux du fournisseur (dataset) : ils ne sont pas publiés par région.
"""
from __future__ import annotations

import math
from functools import lru_cache

import numpy as np
import pandas as pd

from . import config
from .impact import relative_impact
from .router import RoutingResult, route

ORIGINS = {
    "tunis": ("Tunis", 36.81, 10.18),
    "sfax": ("Sfax", 34.74, 10.76),
    "sousse": ("Sousse", 35.83, 10.64),
    "alger": ("Alger", 36.75, 3.06),
    "casablanca": ("Casablanca", 33.57, -7.59),
    "paris": ("Paris", 48.86, 2.35),
}
ZONES = {
    "all": "Toutes les régions",
    "europe": "Europe (UE, Suisse, Royaume-Uni)",
    "ue": "Union européenne uniquement",
}
FIBER_KM_PER_MS = 200.0   # vitesse de la lumière dans la fibre ≈ 2/3 de c
ROUTE_DETOUR = 1.6        # les câbles ne suivent pas le grand cercle
RTT_OVERHEAD_MS = 4.0     # équipements, dernier kilomètre


@lru_cache(maxsize=1)
def load_regions() -> pd.DataFrame:
    grid = pd.read_csv(config.ROOT / "dataset" / "google_region_carbon_2024.csv")
    grid = grid.rename(columns={"Google Cloud Region": "grid_region", "Grid carbon intensity (gCO2eq / kWh)": "grid_g_kwh",
                                "Google CFE": "google_cfe"})[["grid_region", "grid_g_kwh", "google_cfe"]]
    regions = pd.read_csv(config.ROOT / "dataset" / "cloud_regions.csv").merge(grid, on="grid_region", how="left")
    if regions["grid_g_kwh"].isna().any():
        missing = regions.loc[regions["grid_g_kwh"].isna(), "region"].tolist()
        raise ValueError(f"Intensité carbone introuvable pour : {missing}")
    regions["grid_note"] = regions["grid_note"].fillna("")
    regions["id"] = regions["provider"] + ":" + regions["region"]
    return regions


def haversine_km(lat1, lon1, lat2, lon2) -> float:
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 6371.0 * 2 * math.asin(math.sqrt(a))


def rtt_ms(origin: str, lat: float, lon: float) -> float:
    """Aller-retour réseau estimé : distance × détour / vitesse dans la fibre, ×2, + équipements."""
    _, olat, olon = ORIGINS[origin]
    return 2 * haversine_km(olat, olon, lat, lon) * ROUTE_DETOUR / FIBER_KM_PER_MS + RTT_OVERHEAD_MS


def region_provider(model: str, host: str) -> str | None:
    """Fournisseur cloud dont on peut choisir la région (Azure OpenAI, AWS Bedrock, Google Vertex AI)."""
    if host == "Google":
        return None if "AI Studio" in model else "Google"
    return host if host in ("Azure", "AWS") else None


def _zone_ok(zone_value: str, wanted: str) -> bool:
    if wanted == "all":
        return True
    if wanted == "ue":
        return zone_value == "UE"
    return zone_value in ("UE", "Europe")


def expand_paths(r: RoutingResult, origin: str = "tunis", zone: str = "all",
                 latency_budget_s: float = config.DEFAULT_LATENCY_BUDGET_S,
                 weights=(1 / 3, 1 / 3, 1 / 3)) -> pd.DataFrame:
    """Tous les chemins (modèle, région) des modèles qui atteignent la qualité exigée."""
    regions = load_regions()
    cands = r.candidates[r.candidates["quality_ok"]]
    rows = []
    for _, c in cands.iterrows():
        prov = region_provider(c["Model"], c["Host"])
        base = {"model": c["Model"], "host": c["Host"], "company": c.get("Company", ""), "E": c["E"], "W": c["W"],
                "score": c[r.benchmark], "latency_model": c["latency_p95"], "cif_default": c["cif"],
                "base_choice": bool(c.get("selected", False))}
        # Nœud « région non choisie » : moyenne du fournisseur, telle que dans le dataset.
        rows.append({**base, "region_id": f"{c['Host']}:défaut", "region": "non choisie", "provider": c["Host"],
                     "city": f"Réseau {c['Host']}", "country": "", "zone": "Inconnue", "lat": np.nan, "lon": np.nan,
                     "grid_g_kwh": c["cif"] * 1000, "rtt_ms": np.nan, "C": c["C"], "choosable": False,
                     "grid_note": "Moyenne du fournisseur (dataset) : la région n'est pas choisie par le client."})
        if prov is None:
            continue
        for _, g in regions[regions["provider"] == prov].iterrows():
            rows.append({**base, "region_id": g["id"], "region": g["region"], "provider": prov, "city": g["city"],
                         "country": g["country"], "zone": g["zone"], "lat": g["lat"], "lon": g["lon"],
                         "grid_g_kwh": g["grid_g_kwh"], "rtt_ms": rtt_ms(origin, g["lat"], g["lon"]),
                         "C": c["E"] * g["grid_g_kwh"] / 1000, "choosable": True, "grid_note": g["grid_note"]})
    paths = pd.DataFrame(rows)
    if paths.empty:
        return paths
    paths["rel_impact"] = relative_impact(paths, r.ref_a, weights)
    paths["latency_total"] = paths["latency_model"] + paths["rtt_ms"].fillna(0) / 1000
    paths["zone_ok"] = [_zone_ok(z, zone) for z in paths["zone"]]
    paths["latency_ok"] = paths["latency_total"] <= latency_budget_s
    paths["feasible"] = paths["zone_ok"] & paths["latency_ok"]
    # Coût du chemin, puis départage : moins de CO₂, puis plus court délai réseau.
    return paths.sort_values(["rel_impact", "C", "rtt_ms"], na_position="last").reset_index(drop=True)


def route_network(catalog: pd.DataFrame, task: str, origin: str = "tunis", zone: str = "all", max_models: int = 6,
                  **route_kwargs) -> dict:
    r = route(catalog, task, **route_kwargs)
    weights = config.PRIORITIES[route_kwargs.get("priority", "Équilibrée")]
    budget = route_kwargs.get("latency_budget_s", config.DEFAULT_LATENCY_BUDGET_S)
    paths = expand_paths(r, origin, zone, budget, weights)
    feasible = paths[paths["feasible"]] if not paths.empty else paths
    notes = list(r.notes)
    if zone != "all":
        notes.append(f"Zone imposée : {ZONES[zone]}. Les fournisseurs dont la région n'est pas choisie sont exclus, "
                     "car on ne peut pas garantir où leurs données sont traitées.")

    best = feasible.iloc[0] if not feasible.empty else None
    backup = None
    if best is not None:
        other = feasible[feasible["provider"] != best["provider"]]
        backup = other.iloc[0] if not other.empty else None

    # Meilleure région pour le modèle choisi à l'étape 1 (sans changer de modèle).
    same = None
    if r.choice is not None and not feasible.empty:
        s = feasible[feasible["model"] == r.choice["Model"]]
        same = s.iloc[0] if not s.empty else None

    # Sous-graphe à dessiner : les meilleurs modèles et leurs régions admissibles.
    shown_models: list[str] = []
    for m in feasible["model"] if not feasible.empty else []:
        if m not in shown_models:
            shown_models.append(m)
        if len(shown_models) >= max_models:
            break
    for p in (best, backup, same):
        if p is not None and p["model"] not in shown_models:
            shown_models.append(p["model"])
    sub = feasible[feasible["model"].isin(shown_models)] if not feasible.empty else feasible

    def path_dict(p) -> dict | None:
        if p is None:
            return None
        d = {k: _clean(p[k]) for k in ("model", "host", "provider", "region_id", "region", "city", "country", "zone",
                                       "grid_g_kwh", "rtt_ms", "E", "C", "W", "rel_impact", "latency_total",
                                       "latency_model", "score", "choosable", "grid_note")}
        d["co2_saving_vs_a"] = 1 - p["C"] / r.ref_a["C"]
        d["co2_saving_vs_default"] = 1 - p["C"] / (p["E"] * p["cif_default"])
        return d

    base_choice = None
    if r.choice is not None:
        c = r.choice
        base_choice = {"model": c["Model"], "host": c["Host"], "C": float(c["C"]), "E": float(c["E"]), "W": float(c["W"]),
                       "rel_impact": float(c["rel_impact"]), "grid_g_kwh": float(c["cif"]) * 1000}

    regions_used = sub.drop_duplicates("region_id") if not sub.empty else sub
    return {
        "task": task, "task_label": config.TASKS[task]["label"], "length": r.length, "benchmark": r.benchmark,
        "origin": origin, "origin_label": ORIGINS[origin][0], "zone": zone, "zone_label": ZONES[zone],
        "ref_a": {"model": r.ref_a["Model"], "C": float(r.ref_a["C"]), "E": float(r.ref_a["E"]), "W": float(r.ref_a["W"])},
        "base_choice": base_choice,
        "best": path_dict(best), "backup": path_dict(backup), "same_model": path_dict(same),
        "n_paths": int(len(paths)), "n_feasible": int(len(feasible)),
        "graph": {
            "regions": [{k: _clean(g[k]) for k in ("region_id", "region", "provider", "city", "country", "zone",
                                                     "grid_g_kwh", "rtt_ms", "choosable")} for _, g in regions_used.iterrows()],
            "models": shown_models,
            "edges": [{k: _clean(e[k]) for k in ("model", "region_id", "C", "rel_impact", "latency_total")}
                      for _, e in sub.iterrows()],
        },
        "paths": [path_dict(p) for _, p in feasible.head(12).iterrows()],
        "notes": notes,
    }


def _clean(v):
    if isinstance(v, (np.floating, float)):
        return None if math.isnan(v) else float(v)
    if isinstance(v, np.integer):
        return int(v)
    if isinstance(v, np.bool_):
        return bool(v)
    return v
