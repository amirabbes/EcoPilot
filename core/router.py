"""Moteur de décision : optimisation sous contraintes + frontière de Pareto.

Choix = candidat à l'impact relatif minimal parmi ceux qui
  (1) atteignent le seuil de qualité sur le benchmark de la tâche,
  (2) respectent le budget de latence au P95.
"""
from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np
import pandas as pd

from . import config
from .impact import compute_impacts, relative_impact


@dataclass
class RoutingResult:
    task: str
    length: str
    lang: str
    mode: str
    benchmark: str
    quality_fraction: float
    threshold: float
    best_score: float
    fallback: bool
    concise: bool
    choice: pd.Series | None
    ref_a: pd.Series
    ref_b: pd.Series
    candidates: pd.DataFrame
    notes: list[str] = field(default_factory=list)

    def savings(self, ref: pd.Series) -> dict:
        if self.choice is None:
            return {}
        return {
            "énergie": 1 - self.choice["E"] / ref["E"],
            "co2": 1 - self.choice["C"] / ref["C"],
            "eau": 1 - self.choice["W"] / ref["W"],
            "latence": ref["latency_median"] / self.choice["latency_median"],
        }

    def quality_retained(self, ref: pd.Series) -> float | None:
        if self.choice is None or pd.isna(ref.get(self.benchmark)) or ref[self.benchmark] == 0:
            return None
        return float(self.choice[self.benchmark] / ref[self.benchmark])

    def explanation(self) -> str:
        if self.choice is None:
            return "Aucun modèle ne satisfait les contraintes : assouplissez le seuil de qualité ou le budget de latence."
        c = self.choice
        bench = self.benchmark
        reason = (
            f"**{c['Model']}** est le modèle le plus sobre (impact relatif {c['rel_impact']:.1%} de {config.REFERENCE_MODEL}) "
            f"qui atteint au moins {self.quality_fraction:.0%} du meilleur score sur **{bench}** "
            f"(score {c[bench]:.0f} ≥ seuil {self.threshold:.1f}) et dont la latence P95 "
            f"({c['latency_p95']:.0f} s) respecte votre budget."
        )
        if self.fallback:
            reason += (" La confiance du classifieur étant faible, la règle de prudence a exigé que le modèle "
                       "soit aussi bon sur les autres tâches plausibles.")
        return reason


def pareto_front(df: pd.DataFrame, quality_col: str, impact_col: str = "rel_impact") -> pd.Series:
    """Vrai si aucun autre candidat n'a une qualité >= et un impact <= (avec une inégalité stricte)."""
    q = df[quality_col].to_numpy()
    imp = df[impact_col].to_numpy()
    flags = []
    for i in range(len(df)):
        dominated = np.any((q >= q[i]) & (imp <= imp[i]) & ((q > q[i]) | (imp < imp[i])))
        flags.append(not dominated)
    return pd.Series(flags, index=df.index)


def _flagship_only(df: pd.DataFrame) -> pd.DataFrame:
    """Pour l'ablation : une seule variante par famille (le niveau de raisonnement le plus élevé)."""
    idx = df.groupby("family")["level_rank"].idxmax()
    return df.loc[idx]


def _reference_a(impacts_base: pd.DataFrame) -> pd.Series:
    ref = impacts_base[impacts_base["Model"] == config.REFERENCE_MODEL]
    if ref.empty:
        return impacts_base.loc[impacts_base["E"].idxmax()]
    return ref.iloc[0]


def route(
    catalog: pd.DataFrame,
    task: str,
    length: str | None = None,
    lang: str = "en",
    confidence: float = 1.0,
    mode: str = config.DEFAULT_MODE,
    latency_budget_s: float = config.DEFAULT_LATENCY_BUDGET_S,
    priority: str = "Équilibrée",
    concise: bool = False,
    allow_reasoning_choice: bool = True,
    task_probas: dict | None = None,
    confidence_threshold: float = config.CONFIDENCE_THRESHOLD,
    required_tasks: list[str] | None = None,
) -> RoutingResult:
    """required_tasks : tâches dont le seuil de qualité est AUSSI exigé (ex. image + question de maths)."""
    task_cfg = config.TASKS[task]
    length = length or task_cfg["length"]
    rows = catalog[catalog["length"] == length]
    notes: list[str] = []
    bonus = config.LANGUAGE_QUALITY_BONUS.get(lang, 0.0)
    if bonus:
        notes.append(f"Langue « {lang} » : seuil relevé de {bonus:.0%} (aucun benchmark ne mesure cette langue).")

    def fraction_for(t: str) -> float:
        return min(config.MODES[mode] * config.TASKS[t]["quality_scale"] + bonus, config.MAX_QUALITY_FRACTION)

    # Règle de prudence si le classifieur hésite.
    fallback = confidence < confidence_threshold
    extra_tasks: list[str] = []
    if fallback and task_probas:
        # Contrainte robuste : seuil de qualité exigé sur chaque tâche plausible.
        ranked = sorted(task_probas.items(), key=lambda kv: -kv[1])
        cum = 0.0
        for t, p in ranked[: config.PRUDENCE_MAX_TASKS]:
            if t != task:
                extra_tasks.append(t)
            cum += p
            if cum >= config.PRUDENCE_COVERAGE:
                break
        benchmark, fraction = task_cfg["benchmark"], fraction_for(task)
        notes.append(
            f"Confiance {confidence:.0%} < {confidence_threshold:.0%} : règle de prudence — le modèle doit aussi "
            f"atteindre le seuil sur : {', '.join(config.TASKS[t]['label'] for t in extra_tasks) or '—'}."
        )
    elif fallback:
        benchmark = config.FALLBACK_BENCHMARK
        fraction = min(config.FALLBACK_QUALITY_FRACTION + bonus, config.MAX_QUALITY_FRACTION)
        notes.append(f"Confiance {confidence:.0%} < {confidence_threshold:.0%} : modèle polyvalent imposé.")
    else:
        benchmark, fraction = task_cfg["benchmark"], fraction_for(task)

    base = compute_impacts(rows, concise=False)
    impacts = compute_impacts(rows, concise=concise)
    if not allow_reasoning_choice:
        impacts = _flagship_only(impacts)

    ref_a = _reference_a(base)
    weights = config.PRIORITIES[priority]

    cands = impacts.dropna(subset=[benchmark]).copy()
    if cands.empty:
        raise ValueError(f"Aucun modèle n'a de score {benchmark} pour la longueur {length}.")
    best_score = float(cands[benchmark].max())
    threshold = fraction * best_score

    cands["rel_impact"] = relative_impact(cands, ref_a, weights)
    cands["quality_ok"] = cands[benchmark] >= threshold
    extra_ok = pd.Series(True, index=cands.index)
    for t in extra_tasks:
        b = config.TASKS[t]["benchmark"]
        if b == benchmark or impacts[b].notna().sum() == 0:
            continue
        extra_ok &= cands[b].fillna(-np.inf) >= fraction_for(t) * impacts[b].max()
    if extra_tasks and not (cands["quality_ok"] & extra_ok).any():
        notes.append("Aucun modèle n'atteint le seuil sur toutes les tâches plausibles : contrainte robuste relâchée.")
    else:
        cands["quality_ok"] &= extra_ok
    # Multimodal : le modèle doit aussi atteindre le seuil sur la tâche demandée par la question.
    for t in [t for t in (required_tasks or []) if t != task]:
        b = config.TASKS[t]["benchmark"]
        if b == benchmark or impacts[b].notna().sum() == 0:
            continue
        ok_t = cands[b].fillna(-np.inf) >= fraction_for(t) * impacts[b].max()
        if (cands["quality_ok"] & ok_t).any():
            cands["quality_ok"] &= ok_t
            notes.append(f"Image + question : le modèle doit être bon en vision ET en {config.TASKS[t]['label'].lower()}.")
        else:
            notes.append(f"Aucun modèle n'atteint le seuil en vision et en {config.TASKS[t]['label'].lower()} : seule la vision est exigée.")
    cands["latency_ok"] = cands["latency_p95"] <= latency_budget_s
    cands["feasible"] = cands["quality_ok"] & cands["latency_ok"]
    cands["pareto"] = pareto_front(cands, benchmark)

    feasible = cands[cands["feasible"]]
    if feasible.empty:
        quality_only = cands[cands["quality_ok"]]
        if not quality_only.empty:
            notes.append("Aucun modèle ne respecte le budget de latence : choix du plus rapide parmi ceux qui atteignent la qualité.")
            choice = quality_only.loc[quality_only["latency_p95"].idxmin()]
        else:
            choice = None
    else:
        choice = feasible.loc[feasible["rel_impact"].idxmin()]

    base_b = base.dropna(subset=[benchmark])
    top = base_b[base_b[benchmark] == base_b[benchmark].max()]
    ref_b = top.loc[top["E"].idxmin()]

    cands["selected"] = False
    if choice is not None:
        cands.loc[choice.name, "selected"] = True

    return RoutingResult(
        task=task, length=length, lang=lang, mode=mode, benchmark=benchmark,
        quality_fraction=fraction, threshold=threshold, best_score=best_score,
        fallback=fallback, concise=concise, choice=choice, ref_a=ref_a, ref_b=ref_b,
        candidates=cands.sort_values("rel_impact"), notes=notes,
    )
