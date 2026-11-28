# BusDekho — Less Waiting. More Living.

> Real-time public bus tracking, ESP8266 IoT GPS hardware telemetry, AI-assisted bilingual transit queries, and smart commuter utilities powered by Supabase, OpenStreetMap, and FastAPI.

[![License: MIT](https://img.shields.io/badge/License-MIT-red.svg)](./LICENSE)

---

## Team Details — **Team BroCode**

| Role | Name |
| --- | --- |
| **Team Name** | **BroCode** |
| **Team Leader** | **Vidhata Singh** |
| **Member 1** | **Rudra Pratap Singh** |
| **Member 2** | **Gaurav Prajapati** |
| **Member 3** | **Zishan Ahmad** |

---

## Problem Statement

Daily bus commuters in Indian cities and towns face chronic uncertainty:
- **No reliable live bus visibility:** Passengers wait indefinitely at bus stops without knowing if a bus has already passed, is delayed in traffic, or how far away it is.
- **High cost of proprietary fleet GPS:** Small and mid-sized operators lack affordable plug-and-play tracking hardware with secure backend integration.
- **Language & accessibility barriers:** Commuters often need quick answers in **Hindi or English** (via text or voice) instead of navigating complex schedules.
- **Fragmented commuter utilities:** Essential safety and travel features—live trip sharing with family, arrival alarms, nearby hospitals/stops, and lost-and-found reporting—are missing from everyday bus platforms.

**BusDekho's Solution:** Combine low-cost **NodeMCU ESP8266 + NEO-6M GPS** hardware trackers, a **Row-Level Security (RLS) Supabase backend** with Realtime WebSockets, a **deterministic + Gemini AI Transit Assistant**, **rule-based / ML ETA prediction**, and a **fast static web portal** accessible across desktop, tablet, and mobile browsers.

---

## Working Demo & Pitch Materials

- **Live Website Demo (GitHub Pages):** https://vidhatasingh095.github.io/BusDekho-website/ *(auto-deployed from `dist/` via [GitHub Pages workflow](./.github/workflows/pages.yml) — enable **Settings → Pages → Source: GitHub Actions** once after first push)*
- **Local Live Preview:** Run `npm start` and open `http://localhost:4173/website.html` (Role & Live GPS Workspace: `http://localhost:4173/roles.html`)
- **Pitch Materials:** See **[PITCH.md](./PITCH.md)** for the complete Pitch Deck outline, problem-solution narrative, system architecture diagram, and live demo script.

---

## Key Features

- **BusDekho Web Portal (`dist/website.html`, `dist/website.js`):**
  - Bilingual **English / Hindi** switcher, light/dark themes, Overview, Journey Planner, Route Directory, Bus Comparison, Stops, Tickets/Wallet/Saved/Commutes/Budget/History previews.
  - **BusDekho AI Assistant:** Text + Web Speech API voice input/output connected to the tool-scoped `ai-assistant` Supabase Edge Function (`search_buses`, `get_bus_location`, `predict_eta`, `get_route_details`, `get_bus_fare`, `get_delay_status`, `plan_journey`, `get_nearby_services`) and interactive **Rule-based ETA Simulator**.
  - **Smart Travel Tools (`Smart tools`):** Destination Arrival Alarm, Expiring Live Journey Sharing (`journey_shares`), CO₂ Carbon Footprint Tracker, Offline Route Cache, OpenStreetMap Nearby Essential Services (hospitals/bus stops within 5 km via Overpass API), and Lost & Found reporting (`lost_found_reports`).
  - **Coming Soon Services:** `Food Express`, `MediCare`, and `Digital Bus Pass` preview pages with authenticated `Notify Me` subscriptions (`cs_subscriptions`) and commercial ordering/payments safely disabled.
- **Live Fleet & Hardware GPS Portal (`dist/roles.html`, `dist/live.js`):**
  - Interactive **Leaflet + OpenStreetMap** map with live bus markers, Supabase Realtime WebSocket updates (`locations`, `trips`, `gps_devices`), auto-follow, stale/offline hardware indicators, live speed & satellite telemetry, and rule-based mathematical ETA (`ETA = (Remaining Distance / Estimated Speed) * 60 + Delay`).
  - Role-based dashboards for **Passenger**, **Driver** (trip start/stop & live status updates), **Bus Owner** (fleet + GPS device registration & private token rotation), and **Admin** (role approvals + platform device oversight).
  - **Authentication (`dist/backend.js`):** Email/Password, Mobile **SMS OTP (+91)** via Supabase + Twilio Verify (60s cooldown), and **Google Sign-In (PKCE OAuth)**.
- **IoT Hardware Telemetry (`hardware/` & `supabase/functions/gps-update/`):**
  - Complete **NodeMCU ESP8266 ESP-12E** + NEO-6M GPS + 16x2 I2C LCD + status LED firmware sending authenticated HTTPS updates (~every 10s) using SHA-256 hashed per-device tokens (`X-Device-Token`) and archiving historical telemetry into `gps_history`.
- **Python AI & ML Prediction Engine (`ai-engine/`):**
  - Optional FastAPI microservice (`/health`, `/predict/eta`, `/analyze/carbon`) with deterministic rule-based ETA fallback and `train_model.py` (`XGBRegressor`) for training on historical `gps_history` exports.

---

## Repository Structure

```text
├── .github/workflows/pages.yml   # GitHub Pages deployment for dist/
├── dist/                         # Static website frontend (HTML/CSS/JS, no build step)
├── supabase/
│   ├── config.toml               # Supabase project configuration
│   └── functions/
│       ├── ai-assistant/         # Authenticated, tool-scoped Gemini + fallback Edge Function
│       └── gps-update/           # Device-token-authenticated GPS ingestion + gps_history archival
├── database/
│   ├── schema.sql                # Consolidated SQL schema snapshot
│   └── migrations/               # Ordered PostgreSQL & RLS migrations
├── hardware/
│   ├── HARDWARE_SETUP.md         # Wiring & Arduino IDE instructions
│   └── busdekho_gps_tracker/     # ESP8266 firmware + secrets.example.h
├── ai-engine/                    # Python FastAPI + XGBoost ETA microservice & unit tests
├── backend/                      # API docs (REST_API.md), guides & Node.js test suite
├── PITCH.md                      # Team BroCode pitch materials & demo walkthrough
├── LICENSE                       # MIT Open-Source License
└── package.json                  # Local dev server & test runner scripts
```

---

## Setup Steps

### Prerequisites
- **Node.js 20+** (no `npm install` needed for the static website & Node test suite)
- **Python 3.11+** (optional, for the FastAPI/ML `ai-engine`)
- **Arduino IDE** (optional, only if flashing physical ESP8266 hardware — see [`hardware/HARDWARE_SETUP.md`](./hardware/HARDWARE_SETUP.md))

### 1. Run the Website Locally
```powershell
git clone https://github.com/Vidhatasingh095/BusDekho-website.git
cd BusDekho-website
npm start
```
Open **<http://localhost:4173/website.html>** (or `<http://localhost:4173/roles.html>` for the live fleet workspace).

To run on a custom port:
```powershell
$env:PORT = "4193"
npm start
```

### 2. Run Automated Tests
```powershell
npm test
```
Expected result: **17/17 tests passing** across `backend/auth.test.cjs`, `backend/gps-tracking.test.cjs`, and `backend/website-phase1.test.cjs`.

### 3. Run the Python AI & ETA Engine (Optional)
```powershell
cd ai-engine
python -m venv venv
venv\Scripts\activate        # Windows PowerShell
pip install -r requirements.txt
python test_eta.py           # 4/4 ETA & carbon tests
uvicorn main:app --reload --port 8000
```

### 4. Supabase Backend Configuration (For Your Own Project)
The frontend in `dist/backend.js` uses only the public Supabase URL and browser-safe publishable key (`sb_publishable_...`). To connect a custom Supabase project:
1. Update `url` and `key` in [`dist/backend.js`](./dist/backend.js).
2. Apply migrations in [`database/migrations/`](./database/migrations) in filename order.
3. Configure **Authentication → URL Configuration** (`Site URL` and `Redirect URLs` including `/auth-callback.html` and `/website.html`), plus optional **Google OAuth** and **Phone OTP (Twilio Verify)** in the Supabase Dashboard.
4. Deploy [`supabase/functions/gps-update`](./supabase/functions/gps-update/index.ts) and [`supabase/functions/ai-assistant`](./supabase/functions/ai-assistant/index.ts), and set `GEMINI_API_KEY` cleanly in **Supabase Edge Function Secrets** (never in frontend files).

For detailed API contracts and RLS rules, see [`backend/REST_API.md`](./backend/REST_API.md).

---

## Security & Secret Hygiene

- **No exposed passwords or private API keys:** `.env`, `secrets.h`, `hardware/**/secrets.h`, Python virtual environments, and `supabase/.temp/` are excluded via [`.gitignore`](./.gitignore).
- Device authentication uses SHA-256 hashed per-device tokens (`secrets.example.h` provides template placeholders only).
- Server-only secrets (`SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `AI_ENGINE_API_KEY`) are read strictly via `Deno.env.get(...)` / environment variables inside Edge Functions and `ai-engine`, never in client-side `dist/` code.
- Database tables enforce PostgreSQL **Row Level Security (RLS)** policies.

---

## Credits & Acknowledgements

- **Team BroCode:** Vidhata Singh (Team Leader), Rudra Pratap Singh, Gaurav Prajapati, Zishan Ahmad
- **Mapping & Open Transit Data:** [OpenStreetMap](https://www.openstreetmap.org/), [Leaflet](https://leafletjs.com/), and [Overpass API](https://overpass-api.de/)
- **Backend, Auth & Realtime:** [Supabase](https://supabase.com/) (PostgreSQL, RLS, Auth, Realtime, Deno Edge Functions)
- **AI & ML Stack:** [Google Gemini API](https://ai.google.dev/), [FastAPI](https://fastapi.tiangolo.com/), [Scikit-learn](https://scikit-learn.org/), [XGBoost](https://xgboost.readthedocs.io/)
- **Hardware Ecosystem:** ESP8266 Arduino Core, TinyGPS++, LiquidCrystal I2C
- **Media Attribution:** City bus photography by Mitchell Luo on [Unsplash](https://unsplash.com/)

---

## License

Released under the **[MIT License](./LICENSE)**.
