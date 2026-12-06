"""Chargement et nettoyage de master_environmental_dataset.csv."""
from __future__ import annotations

import re
from functools import lru_cache

import numpy as np
import pandas as pd

from . import config

ID_COLUMNS = ["SnapshotDate", "Model", "API ID", "Company", "Size", "Hardware", "Host", "length", "ContextWindow"]

# Colonnes renommées en noms courts pour le reste du code.
RENAME = {
    "Query Length": "out_tokens",
    "First AnswerToken (s)": "ttft",
    "MedianTokens/s": "tps",
    "P95First Chunk (s)": "ttft_p95",
    "P5Tokens/s": "tps_p5",
    "GPUs Power Draw": "p_gpu",
    "Non-GPUs Power Draw": "p_nongpu",
    "Max GPU Power Utilization": "u_gpu_max",
    "Min GPU Power Utilization": "u_gpu_min",
    "Non-GPU Power Utilization": "u_nongpu",
    "PUE": "pue",
    "CIF": "cif",
    "WUE (Site)": "wue_site",
    "WUE (Source)": "wue_source",
    "Mean Combined Energy (Wh)": "energy_wh",
    "Std Combined Energy (Wh)": "energy_std",
    "Mean Combined Carbon (gCO2e)": "carbon_g",
    "Std Combined Carbon (gCO2e)": "carbon_std",
    "Mean Combined Water (Site & Source, mL)": "water_ml",
    "Std Combined Water (Site & Source, mL)": "water_std",
}

LEVEL_RE = re.compile(r"\s*\((minimal|low|medium|high)\)", re.IGNORECASE)
LEVEL_ORDER = {"minimal": 0, "low": 1, None: 2, "medium": 2, "high": 3}


def _to_number(series: pd.Series) -> pd.Series:
    """Convertit '76%', '1,234' ou du texte en float (les % restent sur 0-100)."""
    if pd.api.types.is_numeric_dtype(series):
        return series.astype(float)
    cleaned = series.astype(str).str.replace("%", "", regex=False).str.replace(",", "", regex=False).str.strip()
    return pd.to_numeric(cleaned, errors="coerce")


def reasoning_level(model: str) -> str | None:
    m = LEVEL_RE.search(model)
    return m.group(1).lower() if m else None


def model_family(model: str) -> str:
    return LEVEL_RE.sub("", model).strip()


@lru_cache(maxsize=1)
def load_clean(path: str | None = None) -> pd.DataFrame:
    """Charge tout le dataset, nettoie les types et renomme les colonnes utiles."""
    df = pd.read_csv(path or config.DATASET_PATH, low_memory=False)

    tau2_cols = [c for c in df.columns if config.TAU2_SUBSTRING in c]
    rename = {**RENAME, **config.BENCHMARK_COLUMNS}
    if tau2_cols:
        rename[tau2_cols[0]] = config.TAU2_KEY
    df = df.rename(columns=rename)

    numeric = {col: _to_number(df[col]) for col in df.columns if col not in ID_COLUMNS}
    ids = df[ID_COLUMNS].copy()
    ids["SnapshotDate"] = pd.to_datetime(ids["SnapshotDate"], format="%m/%d/%Y", errors="coerce")
    ids["reasoning_level"] = ids["Model"].map(reasoning_level)
    ids["family"] = ids["Model"].map(model_family)
    return pd.concat([ids, pd.DataFrame(numeric)], axis=1)


CATALOG_CACHE = config.ROOT / "data" / "catalog.pkl"


def _cache_fresh() -> bool:
    return CATALOG_CACHE.exists() and CATALOG_CACHE.stat().st_mtime >= config.DATASET_PATH.stat().st_mtime


@lru_cache(maxsize=1)
def load_catalog(path: str | None = None) -> pd.DataFrame:
    """Catalogue des candidats : dernier instantané, une ligne par (modèle, longueur).

    Les lignes sans latence/débit ou sans impact sont écartées (on ne peut pas les évaluer).
    Un cache (data/catalog.pkl, créé par `python -m core.data --cache`) évite de relire les 75 Mo du dataset
    au démarrage : indispensable sur un petit serveur.
    """
    if path is None and _cache_fresh():
        return pd.read_pickle(CATALOG_CACHE)
    return build_catalog(path)


def build_catalog(path: str | None = None) -> pd.DataFrame:
    df = load_clean(path) if path else load_clean()
    last = df[df["SnapshotDate"] == df["SnapshotDate"].max()].copy()
    last = last[last["length"].isin(config.LENGTHS)]
    last = last.dropna(subset=["energy_wh", "carbon_g", "water_ml", "ttft", "tps"])
    last = last.drop_duplicates(subset=["Model", "length"]).reset_index(drop=True)

    # Débit P5 manquant ou nul -> on retombe sur la médiane (latence moins prudente).
    last["tps_p5"] = last["tps_p5"].where(last["tps_p5"] > 0, last["tps"])
    last["ttft_p95"] = last["ttft_p95"].fillna(last["ttft"])
    last["level_rank"] = last["reasoning_level"].map(lambda l: LEVEL_ORDER.get(l, 2))
    return last


def snapshot_date() -> pd.Timestamp:
    # Le catalogue ne garde que le dernier instantané : même date, sans relire tout le dataset.
    return load_catalog()["SnapshotDate"].max()


def benchmark_coverage(catalog: pd.DataFrame) -> pd.Series:
    """% de modèles ayant un score, par benchmark utilisé."""
    keys = sorted({t["benchmark"] for t in config.TASKS.values()})
    models = catalog.drop_duplicates("Model")
    return (models[keys].notna().mean() * 100).round(1).sort_values(ascending=False)


if __name__ == "__main__":
    import sys
    if "--cache" in sys.argv:
        cat = build_catalog()
        cat.to_pickle(CATALOG_CACHE)
        print(f"Cache écrit : {CATALOG_CACHE} ({len(cat)} lignes)")
        sys.exit(0)
    cat = load_catalog()
    print(f"Instantané : {snapshot_date().date()} | {cat['Model'].nunique()} modèles | {len(cat)} lignes")
    print(benchmark_coverage(cat).to_string())
    print(np.round(cat.groupby("length")["energy_wh"].median(), 3).to_string())
