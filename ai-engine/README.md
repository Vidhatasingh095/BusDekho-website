# BusDekho Python AI & ML Prediction Engine

Optional FastAPI + XGBoost microservice for ETA prediction and carbon analytics.
When no trained `models/eta_model.joblib` file is present, `/predict/eta` automatically uses the deterministic rule-based formula from `eta_calculator.py`.

## Windows Setup

```powershell
cd ai-engine
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
pip freeze > requirements.txt
```

## Run Locally

```powershell
uvicorn main:app --reload --port 8000
```

Set `AI_ENGINE_URL` (and optionally `AI_ENGINE_API_KEY`) in Supabase Edge Function secrets so `ai-assistant` can query `/predict/eta`.

## Train ML Model (after collecting `gps_history` data)

Export historical trip rows with columns `trip_id, remaining_distance_km, speed_kmh, hour_of_day, day_of_week, stops_remaining, actual_arrival_minutes` and run:

```powershell
python train_model.py --data path\to\trips_history.csv
```
