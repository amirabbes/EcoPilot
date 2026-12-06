import os

import pytest

os.environ["ECOPILOT_DB"] = "sqlite://"  # base en mémoire pour les tests

from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

from backend import db as dbmod  # noqa: E402

# Une seule connexion partagée pour que la base en mémoire survive entre les requêtes.
dbmod.engine = dbmod.create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
dbmod.SessionLocal.configure(bind=dbmod.engine)

from backend.main import app  # noqa: E402


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def test_meta(client):
    m = client.get("/api/meta").json()
    assert len(m["tasks"]) == 8 and m["n_models"] > 50


def test_route_and_history(client):
    r = client.post("/api/route", json={"prompt": "Write a Python function that removes duplicates from a list"})
    assert r.status_code == 200
    body = r.json()
    assert body["analysis"]["task"] == "code"
    res = body["result"]
    assert res["choice"]["score"] >= res["threshold"]
    assert 0 < res["savings_vs_a"]["energy"] < 1
    assert any(c["selected"] for c in res["candidates"])

    # Correction de la tâche : met à jour la même requête, sans en créer une nouvelle.
    rid = body["request_id"]
    r2 = client.post("/api/route", json={"prompt": "Write a Python function that removes duplicates from a list",
                                         "task": "math", "request_id": rid}).json()
    assert r2["request_id"] == rid and r2["result"]["task"] == "math"

    hist = client.get("/api/history").json()
    assert len(hist) == 1 and hist[0]["feedback_task"] == "math"
    stats = client.get("/api/stats").json()
    assert stats["requests"] == 1 and stats["saved"]["energy_wh"] > 0


def test_feedback_and_retrain(client):
    rid = client.post("/api/route", json={"prompt": "chnowa a7sen laptop lel programmation?"}).json()["request_id"]
    assert client.post(f"/api/requests/{rid}/feedback", json={"useful": True, "correct_task": "general"}).status_code == 200
    out = client.post("/api/retrain").json()
    assert out["feedback_prompts"] >= 1


def test_models_and_simulate(client):
    m = client.post("/api/models", json={"task": "science", "mode": "Éco"}).json()
    assert m["choice"] is not None and m["benchmark"] == "gpqa"
    sim = client.post("/api/simulate", json={"volume_per_day": 10000, "task_mix": {"code": 50, "general": 50}}).json()
    assert sim["ecopilot"]["energy_mwh"] < sim["baseline"]["energy_mwh"]
    sc = client.post("/api/scenarios", json={"name": "Test", "params": {"task_mix": {"code": 1}}}).json()
    assert client.delete(f"/api/scenarios/{sc['id']}").status_code == 200


def test_validation(client):
    assert client.post("/api/route", json={"prompt": ""}).status_code == 422
    assert client.post("/api/models", json={"task": "cuisine"}).status_code == 422


def test_image_plus_question(client):
    """Image + question : la vision ET la tâche de la question sont exigées."""
    body = {"prompt": "Écris le code Python qui reproduit ce graphique", "has_image": True}
    r = client.post("/api/route", json=body).json()
    assert r["analysis"]["task"] == "vision"
    assert r["analysis"]["text_task"] == "code"
    assert r["analysis"]["required_tasks"] == ["code"]
    assert r["result"]["choice"] is not None
    # Sans image : pas de double contrainte.
    r2 = client.post("/api/route", json={**body, "has_image": False}).json()
    assert r2["analysis"]["required_tasks"] == []
