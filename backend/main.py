"""API EcoPilot (FastAPI).

Développement : uvicorn backend.main:app --reload --port 8000
Production    : cd frontend && npm run build, puis uvicorn backend.main:app --port 8000 (sert aussi le frontend)
"""
from __future__ import annotations

import pickle

import math
import threading
from contextlib import asynccontextmanager
from typing import Literal

import pandas as pd
from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from core import config, vision
from core.data import benchmark_coverage, load_catalog, snapshot_date
from core.impact import formula_check
from core.nlp import LANG_LABELS, PromptAnalyzer, load_prompts
from core.router import RoutingResult, route
from core.simulator import simulate
from core.topology import ORIGINS, ZONES, load_regions, route_network

from .db import RoutingRequest, Scenario, get_session, init_db

FRONTEND_DIST = config.ROOT / "frontend" / "dist"
BENCH_LABELS = {
    "livecodebench": "LiveCodeBench", "aime2025": "AIME 2025", "gpqa": "GPQA Diamond", "ifbench": "IFBench",
    "lcr": "AA-LCR", "tau2": "τ²-Bench", "mmmu": "MMMU-Pro", "intelligence": "Intelligence Index",
}

TaskName = Literal["code", "math", "science", "instructions", "long_context", "agentic", "vision", "general"]
LengthName = Literal["Short", "Medium", "Long"]
LangName = Literal["en", "fr", "ar", "derja"]
OriginName = Literal["tunis", "sfax", "sousse", "alger", "casablanca", "paris"]
ZoneName = Literal["all", "europe", "ue"]


class State:
    analyzer: PromptAnalyzer | None = None
    lock = threading.Lock()
    n_feedback_used = 0


def train_analyzer(extra: pd.DataFrame | None = None) -> PromptAnalyzer:
    df = load_prompts()
    if extra is not None and not extra.empty:
        df = pd.concat([df, extra[["text", "task", "lang"]]], ignore_index=True)
    return PromptAnalyzer("logreg").fit(df)


ANALYZER_CACHE = config.ROOT / "data" / "analyzer.pkl"


def load_or_train_analyzer() -> PromptAnalyzer:
    """Recharge le classifieur préentraîné (scripts/warm_cache.py) s'il est à jour, sinon l'entraîne."""
    if ANALYZER_CACHE.exists() and ANALYZER_CACHE.stat().st_mtime >= config.PROMPTS_PATH.stat().st_mtime:
        try:
            with open(ANALYZER_CACHE, "rb") as f:
                return pickle.load(f)
        except Exception:  # cache illisible (autre version de scikit-learn) : on réentraîne
            pass
    return train_analyzer()


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    load_catalog()
    State.analyzer = load_or_train_analyzer()
    yield


app = FastAPI(title="EcoPilot API", version="1.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
                   allow_methods=["*"], allow_headers=["*"])


# ------------------------------------------------------------------ schémas
class Preferences(BaseModel):
    mode: Literal["Éco", "Équilibré", "Performance"] = config.DEFAULT_MODE
    priority: Literal["Équilibrée", "Énergie", "CO₂", "Eau"] = "Équilibrée"
    latency_budget_s: float = Field(config.DEFAULT_LATENCY_BUDGET_S, ge=1, le=600)
    concise: bool = False


class RouteRequest(Preferences):
    prompt: str = Field(..., min_length=1, max_length=200_000)
    has_image: bool = False
    task: TaskName | None = None      # corrections manuelles
    length: LengthName | None = None
    lang: LangName | None = None
    request_id: int | None = None     # met à jour une requête déjà enregistrée au lieu d'en créer une


class ImageRequest(BaseModel):
    data: str = Field(..., min_length=16, max_length=15_000_000, description="base64 ou data URL")


class ModelsRequest(Preferences):
    task: TaskName = "code"
    length: LengthName | None = None
    lang: LangName = "en"


class Feedback(BaseModel):
    useful: bool | None = None
    correct_task: TaskName | None = None


class NetworkRequest(Preferences):
    task: TaskName = "code"
    length: LengthName | None = None
    lang: LangName = "fr"
    origin: OriginName = "tunis"
    zone: ZoneName = "all"
    confidence: float = Field(1.0, ge=0, le=1)
    task_probas: dict[TaskName, float] | None = None
    max_models: int = Field(6, ge=1, le=12)
    required_tasks: list[TaskName] | None = None


class SimulateRequest(Preferences):
    origin: OriginName = "tunis"
    zone: ZoneName = "all"
    volume_per_day: float = Field(50_000, gt=0, le=1e10)
    lang: LangName = "fr"
    task_mix: dict[TaskName, float]
    length_mix: dict[LengthName, float] = Field(default_factory=lambda: dict(config.DEFAULT_LENGTH_MIX))


class ScenarioCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    params: SimulateRequest


# ------------------------------------------------------------------ sérialisation
def _num(x):
    if x is None:
        return None
    try:
        f = float(x)
    except (TypeError, ValueError):
        return None
    return None if math.isnan(f) or math.isinf(f) else f


def _model_row(row: pd.Series, bench: str) -> dict:
    return {
        "model": row["Model"], "company": row.get("Company"), "host": row.get("Host"),
        "score": _num(row.get(bench)), "rel_impact": _num(row.get("rel_impact")),
        "energy_wh": _num(row["E"]), "co2_g": _num(row["C"]), "water_ml": _num(row["W"]),
        "energy_std": _num(row.get("E_std")), "latency_p95": _num(row["latency_p95"]),
        "latency_median": _num(row["latency_median"]),
        "pareto": bool(row.get("pareto", False)), "feasible": bool(row.get("feasible", False)),
        "quality_ok": bool(row.get("quality_ok", False)), "latency_ok": bool(row.get("latency_ok", False)),
        "selected": bool(row.get("selected", False)),
    }


def _savings(r: RoutingResult, ref: pd.Series) -> dict:
    s = r.savings(ref)
    return {"energy": _num(s.get("énergie")), "co2": _num(s.get("co2")), "water": _num(s.get("eau")),
            "speedup": _num(s.get("latence"))}


def serialize_result(r: RoutingResult) -> dict:
    bench = r.benchmark
    return {
        "task": r.task, "task_label": config.TASKS[r.task]["label"], "length": r.length, "lang": r.lang,
        "mode": r.mode, "benchmark": bench, "benchmark_label": BENCH_LABELS.get(bench, bench),
        "quality_fraction": r.quality_fraction, "threshold": r.threshold, "best_score": r.best_score,
        "fallback": r.fallback, "concise": r.concise,
        "choice": None if r.choice is None else _model_row(r.choice, bench),
        "ref_a": _model_row(r.ref_a, bench), "ref_b": _model_row(r.ref_b, bench),
        "savings_vs_a": _savings(r, r.ref_a) if r.choice is not None else None,
        "savings_vs_b": _savings(r, r.ref_b) if r.choice is not None else None,
        "quality_retained_vs_a": _num(r.quality_retained(r.ref_a)),
        "explanation": r.explanation().replace("**", "").replace(f" {bench} ", f" {BENCH_LABELS.get(bench, bench)} "),
        "notes": r.notes,
        "candidates": [_model_row(row, bench) for _, row in r.candidates.iterrows()],
    }


def _request_dict(q: RoutingRequest) -> dict:
    def saved(ref, val):
        return None if val is None or not ref else 1 - val / ref
    return {
        "id": q.id, "created_at": q.created_at.isoformat(), "prompt": q.prompt, "lang": q.lang,
        "predicted_task": q.predicted_task, "confidence": q.confidence, "task": q.task, "length": q.length,
        "mode": q.mode, "priority": q.priority, "model": q.model, "host": q.host, "score": q.score,
        "energy_wh": q.energy_wh, "co2_g": q.co2_g, "water_ml": q.water_ml,
        "energy_saved": saved(q.ref_energy_wh, q.energy_wh), "fallback": q.fallback,
        "feedback_task": q.feedback_task, "feedback_useful": q.feedback_useful,
    }


# ------------------------------------------------------------------ routes
@app.get("/api/health")
def health():
    return {"status": "ok", "analyzer_ready": State.analyzer is not None}


@app.get("/api/meta")
def meta():
    cat = load_catalog()
    return {
        "tasks": [{"key": k, "label": v["label"], "benchmark": v["benchmark"],
                   "benchmark_label": BENCH_LABELS[v["benchmark"]], "default_length": v["length"]}
                  for k, v in config.TASKS.items()],
        "modes": [{"key": k, "fraction": v} for k, v in config.MODES.items()],
        "priorities": list(config.PRIORITIES),
        "languages": [{"key": k, "label": v} for k, v in LANG_LABELS.items()],
        "lengths": [{"key": k, "output_tokens": config.OUTPUT_TOKENS[k]} for k in config.LENGTHS],
        "default_length_mix": config.DEFAULT_LENGTH_MIX,
        "reference_model": config.REFERENCE_MODEL,
        "confidence_threshold": config.CONFIDENCE_THRESHOLD,
        "snapshot": snapshot_date().date().isoformat(),
        "n_models": int(cat["Model"].nunique()),
        "defaults": {"mode": config.DEFAULT_MODE, "latency_budget_s": config.DEFAULT_LATENCY_BUDGET_S},
    }


@app.post("/api/route")
def route_prompt(req: RouteRequest, db: Session = Depends(get_session)):
    analysis = State.analyzer.analyze(req.prompt, has_image=req.has_image)
    task = req.task or analysis.task
    length = req.length or (analysis.length if task == analysis.task else config.TASKS[task]["length"])
    lang = req.lang or analysis.lang
    corrected = req.task is not None and req.task != analysis.task
    # Image + question : la question dit QUOI faire, l'image SUR QUOI. Les deux qualités sont exigées.
    required = []
    if (req.has_image and analysis.text_task not in (None, "vision", "general")
            and (analysis.text_confidence or 0) >= config.MULTIMODAL_MIN_CONFIDENCE and task == "vision"):
        required = [analysis.text_task]
    try:
        r = route(load_catalog(), task, length=length, lang=lang,
                  confidence=1.0 if corrected else analysis.confidence,
                  task_probas=None if corrected else analysis.probas,
                  mode=req.mode, priority=req.priority, latency_budget_s=req.latency_budget_s, concise=req.concise,
                  required_tasks=required)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc

    c = r.choice
    fields = dict(
        prompt=req.prompt, has_image=req.has_image, lang=lang, predicted_task=analysis.task,
        confidence=analysis.confidence, task=task, length=r.length, mode=req.mode, priority=req.priority,
        latency_budget_s=req.latency_budget_s, concise=req.concise, fallback=r.fallback,
        model=None if c is None else c["Model"], host=None if c is None else c["Host"], benchmark=r.benchmark,
        score=None if c is None else _num(c[r.benchmark]), energy_wh=None if c is None else _num(c["E"]),
        co2_g=None if c is None else _num(c["C"]), water_ml=None if c is None else _num(c["W"]),
        ref_energy_wh=float(r.ref_a["E"]), ref_co2_g=float(r.ref_a["C"]), ref_water_ml=float(r.ref_a["W"]),
    )
    record = db.get(RoutingRequest, req.request_id) if req.request_id else None
    if record is not None and record.prompt == req.prompt:
        for k, v in fields.items():
            setattr(record, k, v)
        if corrected:
            record.feedback_task = task
    else:
        record = RoutingRequest(**fields)
        db.add(record)
    db.commit()

    return {
        "request_id": record.id,
        "analysis": {
            "lang": analysis.lang, "lang_label": analysis.lang_label, "task": analysis.task,
            "task_label": analysis.task_label, "confidence": analysis.confidence, "length": analysis.length,
            "rule": analysis.rule,
            "text_task": analysis.text_task,
            "text_task_label": config.TASKS[analysis.text_task]["label"] if analysis.text_task else None,
            "text_confidence": analysis.text_confidence,
            "required_tasks": required,
            "probas": sorted(({"task": t, "label": config.TASKS[t]["label"], "p": float(p)}
                              for t, p in analysis.probas.items()), key=lambda d: -d["p"]),
        },
        "result": serialize_result(r),
    }


@app.post("/api/image")
def image(req: ImageRequest):
    """Métadonnées d'une image et tokens visuels estimés par famille de VLM. L'image n'est pas conservée."""
    try:
        return vision.inspect_image(vision.decode(req.data))
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc


_NETWORK_CACHE: dict[str, dict] = {}
_NETWORK_CACHE_MAX = 256
_NETWORK_LOCK = threading.Lock()


@app.post("/api/network")
def network(req: NetworkRequest):
    """Routage réseau : meilleur couple (modèle, région cloud) depuis la ville de l'utilisateur.

    Le résultat ne dépend que de la requête et du catalogue figé : on le garde en mémoire pour
    répondre immédiatement aux requêtes répétées (réessais du client, changements d'onglet).
    """
    key = req.model_dump_json()
    with _NETWORK_LOCK:
        cached = _NETWORK_CACHE.get(key)
    if cached is not None:
        return cached
    try:
        result = route_network(load_catalog(), req.task, origin=req.origin, zone=req.zone, max_models=req.max_models,
                             length=req.length, lang=req.lang, confidence=req.confidence, task_probas=req.task_probas,
                             mode=req.mode, priority=req.priority, latency_budget_s=req.latency_budget_s,
                             concise=req.concise, required_tasks=req.required_tasks)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    with _NETWORK_LOCK:
        if len(_NETWORK_CACHE) >= _NETWORK_CACHE_MAX:
            _NETWORK_CACHE.pop(next(iter(_NETWORK_CACHE)))
        _NETWORK_CACHE[key] = result
    return result


@app.get("/api/regions")
def regions():
    r = load_regions()
    return {
        "origins": [{"key": k, "label": v[0]} for k, v in ORIGINS.items()],
        "zones": [{"key": k, "label": v} for k, v in ZONES.items()],
        "regions": r[["id", "provider", "region", "city", "country", "zone", "grid_g_kwh", "google_cfe", "grid_note"]]
        .to_dict(orient="records"),
        "source": "Google Cloud, region-carbon-info (2024), intensité carbone opérationnelle du réseau local, gCO2e/kWh",
    }


@app.post("/api/models")
def models(req: ModelsRequest):
    try:
        r = route(load_catalog(), req.task, length=req.length, lang=req.lang, mode=req.mode,
                  priority=req.priority, latency_budget_s=req.latency_budget_s, concise=req.concise)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    return serialize_result(r)


@app.post("/api/requests/{request_id}/feedback")
def feedback(request_id: int, fb: Feedback, db: Session = Depends(get_session)):
    q = db.get(RoutingRequest, request_id)
    if q is None:
        raise HTTPException(404, "Requête introuvable")
    if fb.useful is not None:
        q.feedback_useful = fb.useful
    if fb.correct_task is not None:
        q.feedback_task = fb.correct_task
    db.commit()
    return _request_dict(q)


@app.get("/api/history")
def history(limit: int = 50, db: Session = Depends(get_session)):
    rows = db.scalars(select(RoutingRequest).order_by(RoutingRequest.created_at.desc()).limit(min(limit, 500))).all()
    return [_request_dict(q) for q in rows]


@app.delete("/api/history")
def clear_history(db: Session = Depends(get_session)):
    db.query(RoutingRequest).delete()
    db.commit()
    return {"deleted": True}


@app.get("/api/stats")
def stats(db: Session = Depends(get_session)):
    R = RoutingRequest
    total = db.scalar(select(func.count(R.id))) or 0
    agg = db.execute(select(
        func.sum(R.ref_energy_wh - R.energy_wh), func.sum(R.ref_co2_g - R.co2_g), func.sum(R.ref_water_ml - R.water_ml),
        func.sum(R.ref_energy_wh), func.sum(R.energy_wh),
    ).where(R.energy_wh.isnot(None))).one()
    by = lambda col: {k: v for k, v in db.execute(select(col, func.count(R.id)).group_by(col)).all()}  # noqa: E731
    corrections = db.scalar(select(func.count(R.id)).where(R.feedback_task.isnot(None))) or 0
    wrong = db.scalar(select(func.count(R.id)).where(R.feedback_task.isnot(None), R.feedback_task != R.predicted_task)) or 0
    useful = db.scalar(select(func.count(R.id)).where(R.feedback_useful.is_(True))) or 0
    rated = db.scalar(select(func.count(R.id)).where(R.feedback_useful.isnot(None))) or 0
    return {
        "requests": total,
        "saved": {"energy_wh": agg[0] or 0.0, "co2_g": agg[1] or 0.0, "water_ml": agg[2] or 0.0},
        "energy_gain": (1 - agg[4] / agg[3]) if agg[3] else None,
        "by_task": by(R.task), "by_lang": by(R.lang), "by_model": by(R.model),
        "corrections": corrections, "misclassified": wrong, "useful": useful, "rated": rated,
        "feedback_in_model": State.n_feedback_used,
    }


@app.post("/api/retrain")
def retrain(db: Session = Depends(get_session)):
    """Réentraîne le classifieur avec les prompts de base + les corrections des utilisateurs."""
    rows = db.execute(select(RoutingRequest.prompt, RoutingRequest.feedback_task, RoutingRequest.lang)
                      .where(RoutingRequest.feedback_task.isnot(None))).all()
    extra = pd.DataFrame(rows, columns=["text", "task", "lang"])
    with State.lock:
        State.analyzer = train_analyzer(extra)
        State.n_feedback_used = len(extra)
    return {"base_prompts": len(load_prompts()), "feedback_prompts": len(extra)}


@app.post("/api/simulate")
def simulate_endpoint(req: SimulateRequest):
    try:
        return simulate(load_catalog(), req.volume_per_day, req.task_mix, req.length_mix, lang=req.lang,
                        origin=req.origin, zone=req.zone, mode=req.mode, priority=req.priority, latency_budget_s=req.latency_budget_s, concise=req.concise)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc


@app.get("/api/scenarios")
def list_scenarios(db: Session = Depends(get_session)):
    rows = db.scalars(select(Scenario).order_by(Scenario.created_at.desc())).all()
    return [{"id": s.id, "name": s.name, "created_at": s.created_at.isoformat(), "params": s.params,
             "result": s.result} for s in rows]


@app.post("/api/scenarios")
def create_scenario(body: ScenarioCreate, db: Session = Depends(get_session)):
    result = simulate_endpoint(body.params)
    s = Scenario(name=body.name, params=body.params.model_dump(), result=result)
    db.add(s)
    db.commit()
    return {"id": s.id, "name": s.name, "created_at": s.created_at.isoformat(), "params": s.params, "result": result}


@app.delete("/api/scenarios/{scenario_id}")
def delete_scenario(scenario_id: int, db: Session = Depends(get_session)):
    s = db.get(Scenario, scenario_id)
    if s is None:
        raise HTTPException(404, "Scénario introuvable")
    db.delete(s)
    db.commit()
    return {"deleted": scenario_id}


def _csv(name: str):
    path = config.RESULTS_DIR / name
    if not path.exists():
        return None
    df = pd.read_csv(path)
    return df.astype(object).where(df.notna(), None).to_dict(orient="records")


@app.get("/api/results")
def results():
    cat = load_catalog()
    return {
        "gains": _csv("gains_par_tache.csv"),
        "ablation": _csv("ablation.csv"),
        "classifiers": _csv("classifieurs.csv"),
        "end_to_end": _csv("bout_en_bout_resume.csv"),
        "threshold_sweep": _csv("seuil_confiance.csv"),
        "formula_check": formula_check(cat),
        "coverage": {k: float(v) for k, v in benchmark_coverage(cat).items()},
        "default_mode": config.DEFAULT_MODE,
    }


# ------------------------------------------------------------------ frontend compilé (production)
if FRONTEND_DIST.exists():
    app.mount("/assets", StaticFiles(directory=FRONTEND_DIST / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str):
        file = FRONTEND_DIST / path
        if path and file.is_file() and FRONTEND_DIST in file.resolve().parents:
            return FileResponse(file)
        return FileResponse(FRONTEND_DIST / "index.html")
