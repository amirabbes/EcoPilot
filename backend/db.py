"""Base de données SQLite (SQLAlchemy) : historique des requêtes, corrections, scénarios."""
from __future__ import annotations

import os
from datetime import datetime, timezone

from sqlalchemy import JSON, Boolean, DateTime, Float, Integer, String, Text, create_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker

from core import config

DB_URL = os.environ.get("ECOPILOT_DB", f"sqlite:///{(config.ROOT / 'data' / 'ecopilot.db').as_posix()}")
engine = create_engine(DB_URL, connect_args={"check_same_thread": False} if DB_URL.startswith("sqlite") else {})
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def now() -> datetime:
    return datetime.now(timezone.utc)


class Base(DeclarativeBase):
    pass


class RoutingRequest(Base):
    __tablename__ = "routing_requests"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, index=True)
    prompt: Mapped[str] = mapped_column(Text)
    has_image: Mapped[bool] = mapped_column(Boolean, default=False)
    # Analyse NLP
    lang: Mapped[str] = mapped_column(String(10))
    predicted_task: Mapped[str] = mapped_column(String(20))
    confidence: Mapped[float] = mapped_column(Float)
    # Décision (tâche éventuellement corrigée par l'utilisateur)
    task: Mapped[str] = mapped_column(String(20), index=True)
    length: Mapped[str] = mapped_column(String(10))
    mode: Mapped[str] = mapped_column(String(20))
    priority: Mapped[str] = mapped_column(String(20))
    latency_budget_s: Mapped[float] = mapped_column(Float)
    concise: Mapped[bool] = mapped_column(Boolean, default=False)
    fallback: Mapped[bool] = mapped_column(Boolean, default=False)
    model: Mapped[str | None] = mapped_column(String(120), nullable=True)
    host: Mapped[str | None] = mapped_column(String(80), nullable=True)
    benchmark: Mapped[str] = mapped_column(String(30))
    score: Mapped[float | None] = mapped_column(Float, nullable=True)
    energy_wh: Mapped[float | None] = mapped_column(Float, nullable=True)
    co2_g: Mapped[float | None] = mapped_column(Float, nullable=True)
    water_ml: Mapped[float | None] = mapped_column(Float, nullable=True)
    ref_energy_wh: Mapped[float] = mapped_column(Float)
    ref_co2_g: Mapped[float] = mapped_column(Float)
    ref_water_ml: Mapped[float] = mapped_column(Float)
    # Retour utilisateur (sert à réentraîner le classifieur)
    feedback_task: Mapped[str | None] = mapped_column(String(20), nullable=True)
    feedback_useful: Mapped[bool | None] = mapped_column(Boolean, nullable=True)


class Scenario(Base):
    __tablename__ = "scenarios"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    name: Mapped[str] = mapped_column(String(120))
    params: Mapped[dict] = mapped_column(JSON)
    result: Mapped[dict] = mapped_column(JSON)


def init_db() -> None:
    Base.metadata.create_all(engine)


def get_session():
    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()
