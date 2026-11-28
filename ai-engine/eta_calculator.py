"""Deterministic rule-based ETA, Haversine distance, and carbon savings helpers."""

from __future__ import annotations

import math
from dataclasses import dataclass


@dataclass(frozen=True)
class EtaBreakdown:
    """Breakdown of a rule-based ETA calculation."""

    remaining_distance_km: float
    estimated_speed_kmh: float
    travel_minutes: float
    stop_wait_minutes: float
    delay_minutes: float
    predicted_eta_minutes: float
    method: str = "rule_based"


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Compute great-circle distance in kilometers between two WGS84 points."""
    radius_km = 6371.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lon2 - lon1)
    a = (
        math.sin(d_phi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2.0) ** 2
    )
    return 2.0 * radius_km * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))


def calculate_rule_based_eta(
    remaining_distance_km: float,
    estimated_speed_kmh: float,
    delay_minutes: float = 0.0,
    stop_wait_minutes: float = 0.0,
) -> EtaBreakdown:
    """Compute ETA = (Remaining Distance / Estimated Speed) * 60 + wait + delay."""
    if remaining_distance_km < 0:
        raise ValueError("remaining_distance_km must be >= 0")
    if estimated_speed_kmh <= 0:
        raise ValueError("estimated_speed_kmh must be > 0")
    if delay_minutes < 0 or stop_wait_minutes < 0:
        raise ValueError("delay_minutes and stop_wait_minutes must be >= 0")

    clamped_speed = max(5.0, min(120.0, float(estimated_speed_kmh)))
    travel_min = (float(remaining_distance_km) / clamped_speed) * 60.0
    total_min = travel_min + float(stop_wait_minutes) + float(delay_minutes)

    return EtaBreakdown(
        remaining_distance_km=round(float(remaining_distance_km), 3),
        estimated_speed_kmh=round(clamped_speed, 2),
        travel_minutes=round(travel_min, 1),
        stop_wait_minutes=round(float(stop_wait_minutes), 1),
        delay_minutes=round(float(delay_minutes), 1),
        predicted_eta_minutes=round(total_min, 1),
    )


def estimate_carbon_saved_kg(distance_km: float, mode_compared: str = "car") -> float:
    """Estimate kg CO2 saved per passenger-km when riding a bus instead of private transport."""
    if distance_km < 0:
        raise ValueError("distance_km must be >= 0")
    bus_kg_per_km = 0.055
    baseline_kg_per_km = 0.171 if mode_compared == "car" else 0.103
    saved = max(0.0, (baseline_kg_per_km - bus_kg_per_km) * float(distance_km))
    return round(saved, 3)
