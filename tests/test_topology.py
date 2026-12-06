import math

import pytest

from core.data import load_catalog
from core.router import route
from core.topology import expand_paths, haversine_km, load_regions, route_network, rtt_ms


@pytest.fixture(scope="module")
def catalog():
    return load_catalog()


def test_regions_have_grid_values():
    r = load_regions()
    assert r["grid_g_kwh"].notna().all() and (r["grid_g_kwh"] >= 0).all()
    assert set(r["provider"]) == {"Azure", "AWS", "Google"}
    assert set(r["zone"]) <= {"UE", "Europe", "Hors Europe"}


def test_distance_and_rtt():
    assert 1400 < haversine_km(36.81, 10.18, 48.86, 2.35) < 1550   # Tunis -> Paris
    assert rtt_ms("tunis", 48.86, 2.35) < rtt_ms("tunis", 39.04, -77.49)


def test_region_changes_only_co2(catalog):
    r = route(catalog, "code")
    paths = expand_paths(r)
    one = paths[paths["model"] == paths.iloc[0]["model"]]
    assert one["E"].nunique() == 1 and one["W"].nunique() == 1
    row = one[one["choosable"]].iloc[0]
    assert math.isclose(row["C"], row["E"] * row["grid_g_kwh"] / 1000)


def test_best_path_is_minimal_and_feasible(catalog):
    n = route_network(catalog, "code")
    best = n["best"]
    assert best is not None
    assert all(p["rel_impact"] >= best["rel_impact"] - 1e-12 for p in n["paths"])
    assert n["backup"] is None or n["backup"]["provider"] != best["provider"]


def test_zone_constraint(catalog):
    n = route_network(catalog, "general", zone="ue")
    assert all(p["zone"] == "UE" for p in n["paths"])


def test_network_never_worse_on_co2_than_model_only(catalog):
    for task in ("code", "math", "vision", "general"):
        n = route_network(catalog, task)
        assert n["best"]["rel_impact"] <= n["base_choice"]["rel_impact"] + 1e-12


def test_api_network():
    from fastapi.testclient import TestClient
    from backend.main import app
    with TestClient(app) as c:
        r = c.post("/api/network", json={"task": "vision", "zone": "europe"})
        assert r.status_code == 200 and r.json()["best"]["zone"] in ("UE", "Europe")
        assert len(c.get("/api/regions").json()["regions"]) == len(load_regions())
