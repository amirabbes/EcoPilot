"""Moteur d'impact physique (méthodologie Jegham et al., 2025 — source du dataset).

Énergie (Wh) = (TTFT + tokens / débit) / 3600
               x (P_GPU x U_GPU + P_horsGPU x U_horsGPU) x PUE x 1000
               (moyenne des scénarios U_GPU min et max)
CO2 (g)      = Énergie (Wh) x CIF (kg/kWh)
Eau (mL)     = Énergie / PUE x WUE_site + Énergie x WUE_source   (L/kWh)

Pour les longueurs présentes dans le dataset, on garde les valeurs du dataset
(issues d'une simulation Monte Carlo) ; la formule sert à extrapoler (mode concis)
via un rapport formule(tokens réduits) / formule(tokens d'origine).
"""
from __future__ import annotations

import numpy as np
import pandas as pd

from . import config


def formula_energy_wh(ttft, tps, out_tokens, p_gpu, p_nongpu, u_gpu_min, u_gpu_max, u_nongpu, pue):
    """Énergie par requête (Wh) selon l'équation 1-2 de Jegham et al."""
    hours = (np.asarray(ttft) + np.asarray(out_tokens) / np.asarray(tps)) / 3600.0
    power_min = np.asarray(p_gpu) * np.asarray(u_gpu_min) + np.asarray(p_nongpu) * np.asarray(u_nongpu)
    power_max = np.asarray(p_gpu) * np.asarray(u_gpu_max) + np.asarray(p_nongpu) * np.asarray(u_nongpu)
    return hours * (power_min + power_max) / 2.0 * np.asarray(pue) * 1000.0


def carbon_g(energy_wh, cif):
    return np.asarray(energy_wh) * np.asarray(cif)


def water_ml(energy_wh, pue, wue_site, wue_source):
    e = np.asarray(energy_wh)
    return e / np.asarray(pue) * np.asarray(wue_site) + e * np.asarray(wue_source)


def _formula_from_rows(rows: pd.DataFrame, out_tokens) -> np.ndarray:
    return formula_energy_wh(
        rows["ttft"], rows["tps"], out_tokens, rows["p_gpu"], rows["p_nongpu"],
        rows["u_gpu_min"], rows["u_gpu_max"], rows["u_nongpu"], rows["pue"],
    )


def compute_impacts(catalog: pd.DataFrame, concise: bool = False, alpha: float = config.CONCISE_ALPHA) -> pd.DataFrame:
    """Ajoute énergie / CO2 / eau / latence P95 pour chaque ligne, avec ou sans mode concis."""
    out = catalog.copy()
    tokens = out["out_tokens"].astype(float)
    factor = np.ones(len(out))
    if concise:
        base = _formula_from_rows(out, tokens)
        reduced = _formula_from_rows(out, tokens * alpha)
        factor = np.where(base > 0, reduced / base, 1.0)
        tokens = tokens * alpha

    out["E"] = out["energy_wh"] * factor
    out["E_std"] = out["energy_std"] * factor
    out["C"] = carbon_g(out["E"], out["cif"])
    out["C_std"] = out["carbon_std"] * factor
    out["W"] = water_ml(out["E"], out["pue"], out["wue_site"], out["wue_source"])
    out["W_std"] = out["water_std"] * factor
    out["tokens_out"] = tokens
    # Latence prudente : délai avant 1er token au P95 + génération au débit P5 (le plus lent).
    out["latency_p95"] = out["ttft_p95"] + tokens / out["tps_p5"]
    out["latency_median"] = out["ttft"] + tokens / out["tps"]
    out["concise"] = concise
    return out


def relative_impact(df: pd.DataFrame, ref: pd.Series, weights=(1 / 3, 1 / 3, 1 / 3)) -> pd.Series:
    """Moyenne pondérée de (E, CO2, eau) exprimés en fraction de la référence."""
    we, wc, ww = weights
    total = we + wc + ww
    return (we * df["E"] / ref["E"] + wc * df["C"] / ref["C"] + ww * df["W"] / ref["W"]) / total


def formula_check(catalog: pd.DataFrame) -> dict:
    """Vérifie que les formules reproduisent les colonnes du dataset (ratio médian)."""
    e = _formula_from_rows(catalog, catalog["out_tokens"])
    return {
        "energie_formule_vs_dataset": float(np.median(e / catalog["energy_wh"])),
        "co2_formule_vs_dataset": float(np.median(carbon_g(catalog["energy_wh"], catalog["cif"]) / catalog["carbon_g"])),
        "eau_formule_vs_dataset": float(np.median(
            water_ml(catalog["energy_wh"], catalog["pue"], catalog["wue_site"], catalog["wue_source"]) / catalog["water_ml"]
        )),
    }
