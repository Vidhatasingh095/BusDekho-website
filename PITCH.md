# BusDekho — Pitch Materials

**Team Name:** BroCode  
**Team Leader:** Vidhata Singh  
**Members:** Rudra Pratap Singh, Gaurav Prajapati, Zishan Ahmad  
**Tagline:** *Less Waiting. More Living.*

---

## 1. Elevator Pitch (30 Seconds)

Every day, millions of daily bus commuters in India lose productive hours guessing when their bus will arrive because city and regional buses lack affordable live tracking and accessible commuter tools. **BusDekho** solves this end-to-end by pairing a low-cost **ESP8266 + NEO-6M GPS hardware tracker** with a secure **Supabase Realtime backend**, a **bilingual (Hindi/English) voice-enabled AI Assistant**, **rule-based & ML ETA predictions**, and commuter safety utilities—turning any bus into a smart, connected transit experience.

---

## 2. Slide-by-Slide Pitch Deck Outline

### Slide 1 — Title
- **BusDekho:** Connected Public Transit & Smart Commuter Platform
- **Team BroCode** — Vidhata Singh (Lead), Rudra Pratap Singh, Gaurav Prajapati, Zishan Ahmad

### Slide 2 — The Problem
1. **Unpredictable Arrivals:** Commuters have no real-time visibility into bus locations, delays, or remaining travel time.
2. **Expensive Proprietary Hardware:** Small fleet operators cannot afford costly commercial GPS subscriptions and locked vendor portals.
3. **Language & Usability Friction:** Many daily riders prefer speaking or reading in Hindi/Hinglish rather than navigating complex timetable apps.
4. **Disconnected Safety & Utility Tools:** Riders lack live expiring journey sharing, stop alerts, nearby hospital/stop lookup, and Lost & Found channels in one place.

### Slide 3 — Our Solution (BusDekho)
- **Commuter Web Platform:** Zero-dependency fast web interface with Overview, Journey Planner, Route Directory, Comparison, Bus Stops, and Smart Tools.
- **Affordable Hardware IoT:** NodeMCU ESP8266 + NEO-6M GPS + 16x2 I2C LCD unit streaming authenticated coordinates every ~10 seconds.
- **Real-Time Map & Role Portal:** Live Leaflet + OpenStreetMap map with Supabase Realtime updates, driver trip start/stop, and owner fleet & device token management.
- **BusDekho AI + ETA Engine:** Bilingual text & speech assistant backed strictly by scoped Supabase data (zero hallucinated locations) + FastAPI/XGBoost ETA prediction pipeline.

### Slide 4 — System Architecture

```mermaid
flowchart LR
  HW["ESP8266 + NEO-6M GPS<br/>(10s HTTPS telemetry)"] -->|"X-Device-Token"| GPS["Supabase Edge Function<br/>gps-update"]
  GPS --> DB[("Supabase PostgreSQL + RLS<br/>locations · trips · gps_history · eta_predictions")]
  DB -->|"Realtime WebSocket"| WEB["BusDekho Website<br/>Leaflet Map · AI · Smart Tools"]
  WEB -->|"User JWT"| AI["Supabase Edge Function<br/>ai-assistant (8 scoped tools)"]
  AI --> GEM["Google Gemini /<br/>Deterministic Fallback"]
  AI --> PY["Python FastAPI AI Engine<br/>Rule-based + XGBoost ETA"]
```

### Slide 5 — What Makes BusDekho Different
- **Security by Design:** SHA-256 hashed per-device hardware tokens, PostgreSQL Row Level Security (RLS), PKCE Google OAuth, Twilio Verify SMS OTP (+91), and zero client-exposed secrets.
- **Zero-Fabrication AI Guarantee:** The AI assistant only invokes 8 read-scoped backend functions (`search_buses`, `get_bus_location`, `predict_eta`, `get_route_details`, `get_bus_fare`, `get_delay_status`, `plan_journey`, `get_nearby_services`) and clearly tells riders when live data is unavailable.
- **Dual Rule-Based + ML ETA Strategy:** Works immediately on Day 1 with deterministic formula `ETA = (Remaining Distance / Estimated Speed) × 60 + Delay`, while archiving telemetry in `gps_history` to train XGBoost models via `train_model.py`.
- **Modular Rollout:** Commercial add-ons (**Food Express**, **MediCare**, **Digital Bus Pass**) are cleanly gated as `Coming Soon` with authenticated `Notify Me` interest capture (`cs_subscriptions`).

### Slide 6 — Live Demo Walkthrough (3-Minute Script)
1. **Landing & Bilingual UX (`0:00–0:45`):** Show `website.html` Overview, switch English ↔ Hindi, browse Route Directory and Bus Stops.
2. **Authentication (`0:45–1:15`):** Sign in cleanly via Email, Mobile OTP (`+91`), or Google OAuth PKCE—user stays inside the unified website experience.
3. **BusDekho AI & ETA Simulator (`1:15–2:00`):** Ask *"Meri bus kahan hai?"* using voice/text and demonstrate the live Rule-Based ETA Simulator (`8 km @ 30 km/h + 4 min delay = 20.0 min`).
4. **Smart Commuter Tools (`2:00–2:30`):** Demonstrate Destination Alarm, Expiring Live Journey Sharing, CO₂ Carbon Tracker, OpenStreetMap Nearby Services, and Lost & Found.
5. **Live GPS & Owner/Driver Portal (`2:30–3:00`):** Open `roles.html` (`Live GPS & fleet`) to show the Leaflet real-time map, hardware online/offline status, satellite count, and device token management.

### Slide 7 — Roadmap & Impact
- **Phase 1 (Completed):** Web portal, Role-based Realtime GPS map, ESP8266 firmware & token security, Phone OTP + Google Auth, AI Assistant, Rule-based ETA, Smart Tools.
- **Phase 2:** Continuous `gps_history` dataset collection → production XGBoost ETA model training (`ai-engine/train_model.py`).
- **Phase 3:** Partner activation for Digital Bus Pass QR verification, route-stop Food Express, and licensed pharmacy MediCare essentials.

### Slide 8 — Team BroCode
- **Vidhata Singh** (Team Leader) — System Architecture, Supabase Integration, Full-Stack & IoT Lead
- **Rudra Pratap Singh** — Frontend Experience, Route Discovery & Smart Tools
- **Gaurav Prajapati** — Backend APIs, Database Security & AI Integration
- **Zishan Ahmad** — Hardware Integration, Testing & Product Pitch
