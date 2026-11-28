"""FastAPI prediction service for BusDekho AI & ML ETA calculations."""

from __future__ import annotations

import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal

try:
    import joblib
except ImportError:
    joblib = None
from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from eta_calculator import calculate_rule_based_eta, estimate_carbon_saved_kg

MODEL_PATH = Path(__file__).parent / "models" / "eta_model.joblib"

app = FastAPI(title="BusDekho AI Prediction Engine", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)


def _load_model_bundle():
    if joblib is not None and MODEL_PATH.exists():
        try:
            return joblib.load(MODEL_PATH)
        except Exception:
            return None
    return None


MODEL_BUNDLE = _load_model_bundle()


def verify_api_key(x_api_key: str | None = Header(default=None)) -> None:
    expected = os.getenv("AI_ENGINE_API_KEY", "").strip()
    if expected and x_api_key != expected:
        raise HTTPException(status_code=401, detail="Invalid or missing AI engine API key.")


class EtaRequest(BaseModel):
    remaining_distance_km: float = Field(..., ge=0, le=2000)
    estimated_speed_kmh: float = Field(default=28.0, gt=0, le=120)
    delay_minutes: float = Field(default=0.0, ge=0, le=600)
    stop_wait_minutes: float = Field(default=0.0, ge=0, le=120)
    stops_remaining: int = Field(default=2, ge=0, le=100)
    hour_of_day: int | None = Field(default=None, ge=0, le=23)
    day_of_week: int | None = Field(default=None, ge=0, le=6)


class CarbonRequest(BaseModel):
    distance_km: float = Field(..., ge=0, le=5000)
    compared_to: Literal["car", "motorbike"] = "car"


@app.get("/health")
def health() -> dict[str, object]:
    return {
        "ok": True,
        "ml_model_loaded": MODEL_BUNDLE is not None,
        "model_path": str(MODEL_PATH),
    }


@app.post("/predict/eta", dependencies=[Depends(verify_api_key)])
def predict_eta(payload: EtaRequest) -> dict[str, object]:
    rule = calculate_rule_based_eta(
        remaining_distance_km=payload.remaining_distance_km,
        estimated_speed_kmh=payload.estimated_speed_kmh,
        delay_minutes=payload.delay_minutes,
        stop_wait_minutes=payload.stop_wait_minutes,
    )

    if MODEL_BUNDLE is not None and "model" in MODEL_BUNDLE:
        now = datetime.now(timezone.utc)
        hour = payload.hour_of_day if payload.hour_of_day is not None else now.hour
        dow = payload.day_of_week if payload.day_of_week is not None else now.weekday()
        features = [[
            payload.remaining_distance_km,
            max(5.0, min(120.0, payload.estimated_speed_kmh)),
            hour,
            dow,
            payload.stops_remaining,
        ]]
        ml_eta = max(0.0, float(MODEL_BUNDLE["model"].predict(features)[0]) + payload.delay_minutes)
        return {
            "prediction_method": "ml_model",
            "predicted_eta_minutes": round(ml_eta, 1),
            "rule_based_reference_minutes": rule.predicted_eta_minutes,
            "travel_minutes": rule.travel_minutes,
            "delay_minutes": rule.delay_minutes,
            "stop_wait_minutes": rule.stop_wait_minutes,
        }

    return {
        "prediction_method": rule.method,
        "predicted_eta_minutes": rule.predicted_eta_minutes,
        "travel_minutes": rule.travel_minutes,
        "delay_minutes": rule.delay_minutes,
        "stop_wait_minutes": rule.stop_wait_minutes,
        "remaining_distance_km": rule.remaining_distance_km,
        "estimated_speed_kmh": rule.estimated_speed_kmh,
    }


@app.post("/analyze/carbon", dependencies=[Depends(verify_api_key)])
def analyze_carbon(payload: CarbonRequest) -> dict[str, object]:
    saved_kg = estimate_carbon_saved_kg(payload.distance_km, payload.compared_to)
    return {
        "distance_km": payload.distance_km,
        "compared_to": payload.compared_to,
        "co2_saved_kg": saved_kg,
    }
