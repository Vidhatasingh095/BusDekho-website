"""Train and evaluate the BusDekho ML ETA prediction model on historical trip data."""

from __future__ import annotations

import argparse
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.metrics import mean_absolute_error, root_mean_squared_error
from sklearn.model_selection import GroupShuffleSplit
from xgboost import XGBRegressor

FEATURE_COLUMNS = [
    "remaining_distance_km",
    "speed_kmh",
    "hour_of_day",
    "day_of_week",
    "stops_remaining",
]
TARGET_COLUMN = "actual_arrival_minutes"


def build_feature_frame(df: pd.DataFrame) -> pd.DataFrame:
    """Extract numeric features expected by the ML model."""
    out = pd.DataFrame()
    out["remaining_distance_km"] = df["remaining_distance_km"].astype(float).clip(lower=0.0)
    out["speed_kmh"] = df["speed_kmh"].astype(float).clip(lower=5.0, upper=120.0)
    out["hour_of_day"] = df["hour_of_day"].astype(int).clip(lower=0, upper=23)
    out["day_of_week"] = df["day_of_week"].astype(int).clip(lower=0, upper=6)
    out["stops_remaining"] = df["stops_remaining"].astype(int).clip(lower=0, upper=100)
    return out


def train_and_evaluate(csv_path: Path, model_output: Path) -> dict[str, float]:
    """Train an XGBRegressor and evaluate it on unseen trips."""
    df = pd.read_csv(csv_path)
    required = set(FEATURE_COLUMNS + [TARGET_COLUMN, "trip_id"])
    missing = required.difference(df.columns)
    if missing:
        raise ValueError(f"CSV is missing required columns: {sorted(missing)}")

    X = build_feature_frame(df)
    y = df[TARGET_COLUMN].astype(float)
    groups = df["trip_id"].astype(str)

    splitter = GroupShuffleSplit(n_splits=1, test_size=0.2, random_state=42)
    train_idx, test_idx = next(splitter.split(X, y, groups=groups))

    model = XGBRegressor(
        n_estimators=200,
        max_depth=5,
        learning_rate=0.06,
        subsample=0.9,
        colsample_bytree=0.9,
        random_state=42,
    )
    model.fit(X.iloc[train_idx], y.iloc[train_idx])

    preds = np.clip(model.predict(X.iloc[test_idx]), a_min=0.0, a_max=None)
    mae = float(mean_absolute_error(y.iloc[test_idx], preds))
    rmse = float(root_mean_squared_error(y.iloc[test_idx], preds))

    model_output.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump({"model": model, "features": FEATURE_COLUMNS, "mae": mae, "rmse": rmse}, model_output)
    return {"mae": round(mae, 3), "rmse": round(rmse, 3), "test_rows": len(test_idx)}


def main() -> None:
    parser = argparse.ArgumentParser(description="Train BusDekho ETA model from historical trip CSV.")
    parser.add_argument("--data", required=True, type=Path, help="Path to historical GPS/trip CSV export.")
    parser.add_argument(
        "--out",
        default=Path(__file__).parent / "models" / "eta_model.joblib",
        type=Path,
        help="Destination path for serialized joblib model.",
    )
    args = parser.parse_args()
    metrics = train_and_evaluate(args.data, args.out)
    print(f"Saved model to {args.out} | unseen test metrics: {metrics}")


if __name__ == "__main__":
    main()
