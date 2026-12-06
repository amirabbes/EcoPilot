"""Évaluation complète d'EcoPilot -> results/*.csv + results/summary.md

Usage : python -m scripts.evaluate
"""
from __future__ import annotations

import sys

import numpy as np
import pandas as pd

from core import config
from core.data import benchmark_coverage, load_catalog, snapshot_date
from core.impact import formula_check
from core.nlp import evaluate_classifiers, expected_length, load_prompts
from core.router import route


def gains_table(catalog: pd.DataFrame) -> pd.DataFrame:
    """Gains par tâche x mode (longueur par défaut de la tâche), contre les références A et B."""
    rows = []
    for task, cfg in config.TASKS.items():
        for mode in config.MODES:
            r = route(catalog, task, mode=mode)
            if r.choice is None:
                continue
            sa, sb = r.savings(r.ref_a), r.savings(r.ref_b)
            rows.append({
                "tâche": task, "benchmark": r.benchmark, "longueur": r.length, "mode": mode,
                "choix": r.choice["Model"], "score": r.choice[r.benchmark], "meilleur_score": r.best_score,
                "qualité_vs_meilleur": r.choice[r.benchmark] / r.best_score,
                "réf_B": r.ref_b["Model"],
                "gain_énergie_vs_A": sa["énergie"], "gain_co2_vs_A": sa["co2"], "gain_eau_vs_A": sa["eau"],
                "gain_énergie_vs_B": sb["énergie"], "gain_co2_vs_B": sb["co2"], "gain_eau_vs_B": sb["eau"],
                "qualité_conservée_vs_A": r.quality_retained(r.ref_a),
                "latence_p95_s": r.choice["latency_p95"],
            })
    return pd.DataFrame(rows)


def ablation_table(catalog: pd.DataFrame, mode: str = config.DEFAULT_MODE) -> pd.DataFrame:
    """Contribution de chaque levier : choix du modèle -> + niveau de raisonnement -> + mode concis."""
    steps = [
        ("1. Choix du modèle (variante max par famille)", dict(allow_reasoning_choice=False, concise=False)),
        ("2. + niveau de raisonnement", dict(allow_reasoning_choice=True, concise=False)),
        ("3. + mode concis (α = 0,75)", dict(allow_reasoning_choice=True, concise=True)),
    ]
    rows = []
    for task in config.TASKS:
        for label, kw in steps:
            r = route(catalog, task, mode=mode, **kw)
            if r.choice is None:
                continue
            s = r.savings(r.ref_a)
            rows.append({"tâche": task, "étape": label, "choix": r.choice["Model"],
                         "gain_énergie_vs_A": s["énergie"], "gain_co2_vs_A": s["co2"], "gain_eau_vs_A": s["eau"]})
    return pd.DataFrame(rows)


class _RouteCache:
    def __init__(self, catalog: pd.DataFrame, mode: str):
        self.catalog, self.mode, self.cache = catalog, mode, {}

    def __call__(self, task, length, lang, probas=None, threshold=0.0):
        conf = 1.0 if probas is None else float(max(probas.values()))
        key = (task, length, lang, threshold)
        if probas is not None and conf < threshold:
            key += tuple(sorted((t, round(p, 2)) for t, p in probas.items()))
        if key not in self.cache:
            self.cache[key] = route(self.catalog, task, length=length, lang=lang, mode=self.mode,
                                    confidence=conf, task_probas=probas, confidence_threshold=threshold)
        return self.cache[key]


def _respects(r, truth) -> bool:
    c = r.choice
    if c is None:
        return False
    score = c.get(truth.benchmark, np.nan)
    return bool(pd.notna(score) and score >= truth.threshold)


def end_to_end(catalog: pd.DataFrame, probas: list[dict], prompts: pd.DataFrame,
               threshold: float = config.CONFIDENCE_THRESHOLD, mode: str = config.DEFAULT_MODE,
               router: _RouteCache | None = None) -> pd.DataFrame:
    """Pipeline complet sur chaque prompt (probabilités hors échantillon) :
    la décision prise avec la tâche prédite respecte-t-elle le seuil de la VRAIE tâche ?
    Comparé avec et sans règle de prudence."""
    router = router or _RouteCache(catalog, mode)
    rows = []
    data = prompts[["text", "task", "lang"]].itertuples(index=False)
    for (text, true_task, lang), p in zip(data, probas):
        pred = max(p, key=p.get)
        length = expected_length(text, pred)
        truth = router(true_task, length, lang)
        raw = router(pred, length, lang)                            # sans règle de prudence
        safe = router(pred, length, lang, probas=p, threshold=threshold)  # avec règle de prudence
        rows.append({
            "lang": lang, "tâche_réelle": true_task, "tâche_prédite": pred, "confiance": p[pred],
            "correct": pred == true_task, "prudence": bool(safe.fallback),
            "choix": None if safe.choice is None else safe.choice["Model"],
            "seuil_respecté_sans_prudence": _respects(raw, truth),
            "seuil_respecté_avec_prudence": _respects(safe, truth),
            "gain_énergie_vs_A_sans_prudence": np.nan if raw.choice is None else 1 - raw.choice["E"] / raw.ref_a["E"],
            "gain_énergie_vs_A_avec_prudence": np.nan if safe.choice is None else 1 - safe.choice["E"] / safe.ref_a["E"],
        })
    return pd.DataFrame(rows)


def threshold_sweep(catalog, probas, prompts, thresholds=(0.0, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8)) -> pd.DataFrame:
    """Compromis qualité / sobriété selon le seuil de confiance de la règle de prudence."""
    router = _RouteCache(catalog, config.DEFAULT_MODE)
    rows = []
    for th in thresholds:
        e = end_to_end(catalog, probas, prompts, threshold=th, router=router)
        rows.append({"seuil_confiance": th, "prudence_déclenchée": e["prudence"].mean(),
                     "seuil_qualité_respecté": e["seuil_respecté_avec_prudence"].mean(),
                     "gain_énergie_vs_A": e["gain_énergie_vs_A_avec_prudence"].mean()})
    return pd.DataFrame(rows)


def main() -> None:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    out = config.RESULTS_DIR
    out.mkdir(exist_ok=True)
    catalog = load_catalog()

    gains = gains_table(catalog)
    gains.to_csv(out / "gains_par_tache.csv", index=False)
    abl = ablation_table(catalog)
    abl.to_csv(out / "ablation.csv", index=False)

    prompts = load_prompts()
    clf = evaluate_classifiers(prompts)
    clf["classifiers"].to_csv(out / "classifieurs.csv", index=False)
    clf["lang_confusion"].to_csv(out / "langue_confusion.csv")
    e2e = end_to_end(catalog, clf["probas_logreg"], prompts)
    e2e.to_csv(out / "bout_en_bout.csv", index=False)
    sweep = threshold_sweep(catalog, clf["probas_logreg"], prompts)
    sweep.to_csv(out / "seuil_confiance.csv", index=False)

    checks = formula_check(catalog)
    cov = benchmark_coverage(catalog)

    eq = gains[gains["mode"] == config.DEFAULT_MODE]
    abl_mean = abl.groupby("étape")[["gain_énergie_vs_A", "gain_co2_vs_A", "gain_eau_vs_A"]].mean()
    e2e_cols = ["correct", "prudence", "seuil_respecté_sans_prudence", "seuil_respecté_avec_prudence",
                "gain_énergie_vs_A_sans_prudence", "gain_énergie_vs_A_avec_prudence"]
    e2e_lang = e2e.groupby("lang")[e2e_cols].mean()
    e2e_lang.loc["global"] = e2e[e2e_cols].mean()
    e2e_lang.to_csv(out / "bout_en_bout_resume.csv")
    cov = cov.rename("couverture_%")

    pct = lambda x: f"{x:.1%}"  # noqa: E731
    lines = [
        "# Résultats EcoPilot",
        "",
        f"Instantané : {snapshot_date().date()} · {catalog['Model'].nunique()} modèles · {len(catalog)} lignes (modèle x longueur)",
        "",
        "## Vérification des formules (Jegham et al.) — ratio médian formule / dataset",
        *[f"- {k} : {v:.3f}" for k, v in checks.items()],
        "",
        f"## Gains par tâche — mode {config.DEFAULT_MODE}",
        eq[["tâche", "choix", "qualité_vs_meilleur", "gain_énergie_vs_A", "gain_co2_vs_A", "gain_eau_vs_A",
            "réf_B", "gain_énergie_vs_B"]].to_markdown(index=False, floatfmt=".3f"),
        "",
        f"Moyenne vs A : énergie {pct(eq['gain_énergie_vs_A'].mean())}, CO₂ {pct(eq['gain_co2_vs_A'].mean())}, "
        f"eau {pct(eq['gain_eau_vs_A'].mean())}. Moyenne vs B : énergie {pct(eq['gain_énergie_vs_B'].mean())}.",
        "",
        "## Ablation (moyenne sur les tâches)",
        abl_mean.to_markdown(floatfmt=".3f"),
        "",
        "## Classifieur de tâche (validation croisée 5 plis)",
        clf["classifiers"].drop(columns="kind").to_markdown(index=False, floatfmt=".3f"),
        "",
        f"Détection de langue : exactitude {pct(clf['lang_accuracy'])} sur {clf['n_prompts']} prompts "
        "(lexique conçu sur ces prompts : estimation optimiste).",
        "",
        "## Bout en bout (tâche prédite -> routage)",
        f"Tâche correcte : {pct(e2e['correct'].mean())}. Décisions qui respectent le seuil de qualité de la vraie tâche : "
        f"{pct(e2e['seuil_respecté_sans_prudence'].mean())} sans règle de prudence, "
        f"{pct(e2e['seuil_respecté_avec_prudence'].mean())} avec (déclenchée sur {pct(e2e['prudence'].mean())} des prompts).",
        "",
        e2e_lang.to_markdown(floatfmt=".3f"),
        "",
        "### Choix du seuil de confiance (compromis qualité / sobriété)",
        sweep.to_markdown(index=False, floatfmt=".3f"),
        "",
        "## Couverture des benchmarks (% des modèles)",
        cov.to_markdown(),
    ]
    (out / "summary.md").write_text("\n".join(lines), encoding="utf-8")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
