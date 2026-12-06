import numpy as np
import pytest

from core import config
from core.data import load_catalog
from core.impact import compute_impacts, formula_check
from core.nlp import PromptAnalyzer, detect_language, normalize
from core.router import pareto_front, route


@pytest.fixture(scope="module")
def catalog():
    return load_catalog()


@pytest.fixture(scope="module")
def analyzer():
    return PromptAnalyzer().fit()


def test_catalog_last_snapshot(catalog):
    assert catalog["SnapshotDate"].nunique() == 1
    assert catalog["Model"].nunique() > 50
    assert not catalog.duplicated(["Model", "length"]).any()


def test_formulas_match_dataset(catalog):
    chk = formula_check(catalog)
    assert chk["co2_formule_vs_dataset"] == pytest.approx(1.0, abs=0.01)
    assert chk["eau_formule_vs_dataset"] == pytest.approx(1.0, abs=0.01)
    assert 0.9 < chk["energie_formule_vs_dataset"] < 1.05


def test_concise_reduces_impact(catalog):
    base, conc = compute_impacts(catalog), compute_impacts(catalog, concise=True)
    assert (conc["E"] <= base["E"] + 1e-12).all()
    assert (conc["latency_p95"] <= base["latency_p95"] + 1e-9).all()


@pytest.mark.parametrize("task", list(config.TASKS))
def test_route_respects_constraints(catalog, task):
    r = route(catalog, task)
    assert r.choice is not None
    assert r.choice[r.benchmark] >= r.threshold
    assert r.choice["latency_p95"] <= config.DEFAULT_LATENCY_BUDGET_S
    feasible = r.candidates[r.candidates["feasible"]]
    assert r.choice["rel_impact"] == pytest.approx(feasible["rel_impact"].min())
    assert r.savings(r.ref_a)["énergie"] > 0


def test_stricter_mode_never_lowers_quality(catalog):
    eco = route(catalog, "code", mode="Éco")
    perf = route(catalog, "code", mode="Performance")
    assert perf.choice["livecodebench"] >= eco.choice["livecodebench"]


def test_language_bonus_raises_threshold(catalog):
    assert route(catalog, "code", lang="derja").threshold > route(catalog, "code", lang="en").threshold


def test_prudence_adds_constraints(catalog):
    probas = {"code": 0.45, "math": 0.40, "general": 0.15}
    r = route(catalog, "code", confidence=0.45, task_probas=probas)
    assert r.fallback
    math_threshold = route(catalog, "math").threshold
    assert r.choice["aime2025"] >= math_threshold


def test_pareto_front():
    import pandas as pd
    df = pd.DataFrame({"q": [90, 80, 70, 85], "rel_impact": [1.0, 0.5, 0.6, 1.2]})
    assert pareto_front(df, "q").tolist() == [True, True, False, False]


@pytest.mark.parametrize("text,lang", [
    ("Write a function that sorts a list", "en"),
    ("Explique-moi la photosynthèse", "fr"),
    ("ما هي عاصمة اليابان؟", "ar"),
    ("شنوة أحسن طريقة باش نتعلم البرمجة؟", "derja"),
    ("kifech na3mel loop fel python", "derja"),
])
def test_language_detection(text, lang):
    assert detect_language(text) == lang


def test_normalize_arabic():
    assert normalize("أَحْمَد") == "احمد"


def test_rules(analyzer):
    assert analyzer.analyze("Décris cette figure", has_image=True).task == "vision"
    assert analyzer.analyze("x " * 4000).task == "long_context"
    a = analyzer.analyze("Write a Python function that removes duplicates from a list")
    assert a.task == "code" and 0 <= a.confidence <= 1
    assert np.isclose(sum(a.probas.values()), 1, atol=0.01)


def test_simulate_cache_is_linear_in_volume():
    """Le cache par cellule ne change rien : doubler le volume double exactement les impacts."""
    from core.simulator import _CELLS, simulate
    cat = load_catalog()
    mix = {"code": 0.5, "general": 0.5}
    lm = {"Short": 0.7, "Medium": 0.25, "Long": 0.05}
    _CELLS.clear()
    a = simulate(cat, 10_000, mix, lm)
    b = simulate(cat, 20_000, mix, lm)
    for k in ("energy_mwh", "co2_t", "water_kl"):
        assert abs(b["baseline"][k] - 2 * a["baseline"][k]) < 1e-9
        assert abs(b["network"][k] - 2 * a["network"][k]) < 1e-9
    assert a["gain"] == b["gain"]
