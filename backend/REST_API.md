# BusDekho Shared REST, Edge Function, and Realtime API

The shared backend is hosted on Supabase (`https://mtvxgtxsosjdyojgerfl.supabase.co`) using PostgreSQL, Auth, PostgREST, Supabase Realtime, and Supabase Edge Functions. Both the website (`dist/`) and mobile application share this single backend.

## 1. Authentication Headers

- **User requests (Website & Mobile):**
  - `apikey: <SUPABASE_PUBLISHABLE_KEY>`
  - `Content-Type: application/json`
  - `Authorization: Bearer <user_access_token>` (for authenticated endpoints)
- **Hardware GPS device requests (`gps-update` Edge Function only):**
  - `Content-Type: application/json`
  - `X-Device-Token: <private_per_device_token>` (or `Authorization: Bearer <private_per_device_token>`)
  - Optional: `X-Device-ID: <device_uid>`
- Never embed a `service_role` key or private device tokens in website or mobile client code.

---

## 2. Supabase Auth Endpoints

- `POST /auth/v1/signup` — email/password signup
- `POST /auth/v1/token?grant_type=password` — email/password login
- `POST /auth/v1/otp` — request phone OTP (requires SMS provider)
- `POST /auth/v1/verify` — verify phone OTP
- `GET /auth/v1/authorize` — Google OAuth with S256 PKCE
- `POST /auth/v1/token?grant_type=pkce` — OAuth code exchange
- `POST /auth/v1/token?grant_type=refresh_token` — refresh session
- `GET /auth/v1/user` — current authenticated user
- `POST /auth/v1/logout` — revoke session

---

## 3. Core Tables & RLS Expectations (`/rest/v1/{table}`)

Existing tables preserved: `profiles`, `role_grants`, `role_requests`, `buses`, `trips`, `locations`, `favourites`, `support_tickets`, `emergency_reports`.

### Extended `public.locations`

| Column        | Type               | Notes                                   |
| ------------- | ------------------ | --------------------------------------- |
| `trip_id`     | `uuid` PK          | References `public.trips(id)`           |
| `latitude`    | `double precision` | `-90..90`                               |
| `longitude`   | `double precision` | `-180..180`                             |
| `accuracy`    | `double precision` | Meters (`>= 0`)                         |
| `speed_kmph`  | `double precision` | Optional (`0..300`)                     |
| `heading`     | `double precision` | Optional (`0..360`)                     |
| `satellites`  | `integer`          | Optional (`0..100`)                     |
| `hdop`        | `double precision` | Optional (`0..100`)                     |
| `source`      | `text`             | `'browser'` or `'hardware'`             |
| `device_id`   | `uuid`             | Nullable FK to `public.gps_devices(id)` |
| `recorded_at` | `timestamptz`      | Optional hardware GPS fix UTC timestamp |
| `updated_at`  | `timestamptz`      | Server-stamped update time              |

- **Passenger / Authenticated Read:** `GET /rest/v1/locations?select=*` (RLS only returns rows whose `trip_id` belongs to a `running` trip).
- **Driver Browser GPS Fallback:** `POST /rest/v1/locations` with `Prefer: resolution=merge-duplicates,return=representation`.

### New `public.gps_devices` (Owner / Admin / Assigned Driver)

- `GET /rest/v1/gps_devices?order=created_at.desc` — returns devices owned by caller (owners), assigned to caller's bus (drivers), or all devices (admins). Never contains raw tokens or hashes.
- `PATCH /rest/v1/gps_devices?id=eq.<device_id>` — owners (for their own devices & buses) and admins can update `label`, `bus_id` (UUID or `null` to unassign), `status` (`'active'` | `'disabled'`), and `hardware_model`. Telemetry fields (`last_seen_at`, `last_latitude`, etc.) are read-only for clients.
- `DELETE /rest/v1/gps_devices?id=eq.<device_id>` — delete device (owner or admin).

### Safe Read View `public.bus_hardware_status` (All Authenticated Users)

- `GET /rest/v1/bus_hardware_status?select=bus_id,device_status,last_seen_at,last_fix_valid,last_satellites,firmware_version,updated_at`
- Allows passengers (website and mobile) to display **Hardware Online / Offline** status for any bus without exposing device UIDs, owner IDs, coordinates when idle, or tokens.
- Recommended client freshness thresholds:
  - **Online:** `device_status === 'active'` and `now - last_seen_at <= 45s`
  - **Delayed:** `45s < now - last_seen_at <= 120s`
  - **Offline:** `now - last_seen_at > 120s` or `last_seen_at === null`

---

## 4. Device Registration & Token Rotation RPCs

Device creation and token rotation must use these RPCs so raw tokens are hashed (SHA-256) into `private.gps_device_secrets` and returned **only once**.

### `POST /rest/v1/rpc/register_gps_device`

Requires an approved `owner` (in `role_grants`) or `admin`.

**Request body:**

```json
{
  "p_device_uid": "BD-ESP8266-01",
  "p_label": "Route 522 Bus Tracker",
  "p_bus_id": "Optional-Bus-UUID-or-null",
  "p_hardware_model": "ESP8266-NEO6M"
}
```

**Response (`200 OK`):**

```json
{
  "device": {
    "id": "...",
    "device_uid": "BD-ESP8266-01",
    "label": "Route 522 Bus Tracker",
    "owner_id": "...",
    "bus_id": "...",
    "status": "active",
    "token_hint": "bd_dev_9a4f1b..."
  },
  "device_token": "bd_dev_<64_hex_chars>"
}
```

### `POST /rest/v1/rpc/rotate_gps_device_token`

**Request body:**

```json
{
  "p_device_id": "<device-uuid>"
}
```

**Response (`200 OK`):** Returns `{ "device_id", "device_uid", "token_hint", "device_token" }` once and invalidates the previous token immediately.

---

## 5. Hardware Telemetry Edge Function (`gps-update`)

**Endpoint:** `POST https://mtvxgtxsosjdyojgerfl.supabase.co/functions/v1/gps-update`

### Request Headers

- `Content-Type: application/json`
- `X-Device-Token: <device_token>`
- Optional: `X-Device-ID: <device_uid>`

### Request Body

```json
{
  "device_uid": "BD-ESP8266-01",
  "latitude": 28.613939,
  "longitude": 77.209021,
  "speed_kmph": 34.5,
  "heading": 182.4,
  "satellites": 8,
  "hdop": 1.1,
  "accuracy_m": 5.5,
  "fix_valid": true,
  "recorded_at": "2026-11-27T00:00:00Z",
  "firmware_version": "1.0.0"
}
```

- When waiting for satellite lock, the device may send `"fix_valid": false` without `latitude`/`longitude` to record an online heartbeat.
- Coordinates `(0, 0)` or out-of-range values are rejected with `422 Unprocessable Entity`.

### Responses

- `200 OK` (`mode: "tracking"`): Device authenticated, bus has a running trip, `public.locations` upserted.
- `200 OK` (`mode: "standby"`): Device online, bus assigned, waiting for driver to start a trip (`public.locations` not updated).
- `200 OK` (`mode: "unassigned"`): Device online, no `bus_id` assigned yet.
- `200 OK` (`mode: "heartbeat"`): Running trip exists, device online with `fix_valid: false`.
- `401 Unauthorized`: Missing or invalid `X-Device-Token`.
- `403 Forbidden`: Device `disabled` or `device_uid` mismatch.
- `422 Unprocessable Entity`: Invalid coordinates, `(0, 0)` fix, or out-of-range telemetry.

---

## 6. Supabase Realtime Subscriptions

Tables published to `supabase_realtime`: `public.locations`, `public.trips`, `public.gps_devices`, `public.bus_hardware_status`.

### WebSocket Endpoint

`wss://mtvxgtxsosjdyojgerfl.supabase.co/realtime/v1/websocket?apikey=<SUPABASE_PUBLISHABLE_KEY>&vsn=1.0.0`

### Join Payload (`phx_join`)

```json
{
  "topic": "realtime:busdekho-live",
  "event": "phx_join",
  "payload": {
    "config": {
      "postgres_changes": [
        { "event": "*", "schema": "public", "table": "locations" },
        { "event": "*", "schema": "public", "table": "trips" },
        { "event": "*", "schema": "public", "table": "gps_devices" }
      ]
    },
    "access_token": "<user_access_token>"
  },
  "ref": "1"
}
```

- Clients must send a Phoenix `heartbeat` every 25 seconds (`{"topic":"phoenix","event":"heartbeat","payload":{},"ref":"2"}`) and send an `access_token` push whenever the Supabase Auth session refreshes.
- `postgres_changes` respects each table's RLS policy: passengers receive `locations` updates only for `running` trips, and owners/admins/assigned drivers also receive `gps_devices` status updates.
