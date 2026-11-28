// Supabase Edge Function: gps-update
// Ingests authenticated GPS telemetry from BusDekho ESP8266 hardware trackers,
// updates device diagnostics, and streams live coordinates to public.locations
// whenever the assigned bus has an active running trip.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-device-token, x-device-id',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

interface GpsPayload {
  device_uid?: string;
  latitude?: number;
  longitude?: number;
  speed_kmph?: number | null;
  speed_kmh?: number | null;
  heading?: number | null;
  satellites?: number | null;
  hdop?: number | null;
  accuracy_m?: number | null;
  fix_valid?: boolean;
  recorded_at?: string | null;
  timestamp?: string | null;
  firmware_version?: string | null;
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function extractDeviceToken(req: Request): string {
  const headerToken = req.headers.get('x-device-token')?.trim();
  if (headerToken) return headerToken;
  const authHeader = req.headers.get('authorization')?.trim() ?? '';
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    return authHeader.slice(7).trim();
  }
  return '';
}

function parseFiniteNumber(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return value;
}

function sanitizeIsoTimestamp(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return null;
  // Reject wildly out-of-range RTC timestamps (e.g. year 1970/2000 from uninitialized GPS)
  if (ms < Date.UTC(2024, 0, 1) || ms > Date.now() + 3600_000) return null;
  return new Date(ms).toISOString();
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ ok: false, error: 'Method not allowed. Use POST.' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceRoleKey) {
    console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variable');
    return jsonResponse({ ok: false, error: 'Server configuration incomplete.' }, 500);
  }

  const rawToken = extractDeviceToken(req);
  if (!rawToken || rawToken.length < 16 || rawToken.length > 256) {
    return jsonResponse({ ok: false, error: 'Missing or invalid device authentication token.' }, 401);
  }

  let payload: GpsPayload;
  try {
    const rawText = await req.text();
    if (!rawText || rawText.length > 8192) {
      return jsonResponse({ ok: false, error: 'Request body is empty or exceeds 8KB limit.' }, 400);
    }
    payload = JSON.parse(rawText) as GpsPayload;
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return jsonResponse({ ok: false, error: 'JSON payload must be an object.' }, 400);
    }
  } catch {
    return jsonResponse({ ok: false, error: 'Malformed JSON body.' }, 400);
  }

  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const tokenHash = await sha256Hex(rawToken);
  const { data: authRows, error: authError } = await supabaseAdmin.rpc('verify_gps_device_token', {
    p_token_hash: tokenHash,
  });

  if (authError) {
    console.error('verify_gps_device_token error:', authError.message);
    return jsonResponse({ ok: false, error: 'Failed to authenticate device.' }, 500);
  }

  const device = Array.isArray(authRows) ? authRows[0] : authRows;
  if (!device) {
    return jsonResponse({ ok: false, error: 'Unauthorized device token.' }, 401);
  }

  if (device.status !== 'active') {
    return jsonResponse({ ok: false, error: 'GPS device is disabled.' }, 403);
  }

  const claimedUid = (payload.device_uid ?? req.headers.get('x-device-id') ?? '').trim();
  if (claimedUid && claimedUid !== device.device_uid) {
    return jsonResponse({ ok: false, error: 'Device UID does not match authentication token.' }, 403);
  }

  const fixValid = payload.fix_valid !== false;
  const lat = parseFiniteNumber(payload.latitude);
  const lng = parseFiniteNumber(payload.longitude);
  const speed = parseFiniteNumber(payload.speed_kmph ?? payload.speed_kmh);
  const heading = parseFiniteNumber(payload.heading);
  const satellites = parseFiniteNumber(payload.satellites);
  const hdop = parseFiniteNumber(payload.hdop);
  const accuracy = parseFiniteNumber(payload.accuracy_m);
  const firmwareVersion =
    typeof payload.firmware_version === 'string' && payload.firmware_version.trim()
      ? payload.firmware_version.trim().slice(0, 40)
      : null;

  if (speed !== null && (speed < 0 || speed > 300)) {
    return jsonResponse({ ok: false, error: 'speed_kmph must be between 0 and 300.' }, 422);
  }
  if (heading !== null && (heading < 0 || heading > 360)) {
    return jsonResponse({ ok: false, error: 'heading must be between 0 and 360.' }, 422);
  }
  if (satellites !== null && (!Number.isInteger(satellites) || satellites < 0 || satellites > 100)) {
    return jsonResponse({ ok: false, error: 'satellites must be an integer between 0 and 100.' }, 422);
  }
  if (hdop !== null && (hdop < 0 || hdop > 100)) {
    return jsonResponse({ ok: false, error: 'hdop must be between 0 and 100.' }, 422);
  }
  if (accuracy !== null && accuracy < 0) {
    return jsonResponse({ ok: false, error: 'accuracy_m must be >= 0.' }, 422);
  }

  if (fixValid) {
    if (lat === null || lng === null || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      return jsonResponse(
        { ok: false, error: 'Valid latitude (-90..90) and longitude (-180..180) are required when fix_valid is true.' },
        422,
      );
    }
    // Reject Null Island (0, 0) uninitialized GPS coordinates
    if (Math.abs(lat) < 0.0001 && Math.abs(lng) < 0.0001) {
      return jsonResponse(
        { ok: false, error: 'Coordinates (0, 0) indicate an uninitialized GPS fix and were rejected.' },
        422,
      );
    }
  }

  const nowIso = new Date().toISOString();
  const recordedAt = sanitizeIsoTimestamp(payload.recorded_at ?? payload.timestamp);
  const derivedAccuracy = accuracy !== null ? accuracy : hdop !== null ? Math.round(hdop * 5 * 10) / 10 : null;

  // Lookup running trip if bus is assigned
  let activeTrip: {
    id: string;
    bus_id: string;
    next_stop: string | null;
    delay_minutes: number | null;
  } | null = null;
  if (device.bus_id) {
    const { data: tripData, error: tripError } = await supabaseAdmin
      .from('trips')
      .select('id, bus_id, next_stop, delay_minutes')
      .eq('bus_id', device.bus_id)
      .eq('status', 'running')
      .maybeSingle();

    if (tripError) {
      console.error('Failed to query running trip:', tripError.message);
      return jsonResponse({ ok: false, error: 'Failed to inspect active trip.' }, 500);
    }
    activeTrip = tripData;
  }

  // Always update device diagnostics / online heartbeat
  const deviceUpdate: Record<string, unknown> = {
    last_seen_at: nowIso,
    last_fix_valid: fixValid && lat !== null && lng !== null,
    last_satellites: satellites,
    last_hdop: hdop,
    last_speed_kmph: speed,
    last_trip_id: activeTrip?.id ?? null,
    updated_at: nowIso,
  };
  if (firmwareVersion) deviceUpdate.firmware_version = firmwareVersion;
  if (fixValid && lat !== null && lng !== null) {
    deviceUpdate.last_latitude = lat;
    deviceUpdate.last_longitude = lng;
  }

  const { error: deviceUpdateError } = await supabaseAdmin
    .from('gps_devices')
    .update(deviceUpdate)
    .eq('id', device.device_id);

  if (deviceUpdateError) {
    console.error('Failed to update gps_devices:', deviceUpdateError.message);
    return jsonResponse({ ok: false, error: 'Failed to record device heartbeat.' }, 500);
  }

  // Append historical GPS sample whenever a valid fix arrives for an assigned bus
  if (device.bus_id && fixValid && lat !== null && lng !== null) {
    const { error: historyError } = await supabaseAdmin.from('gps_history').insert({
      bus_id: device.bus_id,
      trip_id: activeTrip?.id ?? null,
      device_id: device.device_id,
      latitude: lat,
      longitude: lng,
      speed_kmh: speed,
      heading: heading !== null && heading >= 0 && heading < 360 ? heading : null,
      satellites,
      hdop,
      recorded_at: recordedAt ?? nowIso,
    });
    if (historyError) {
      console.warn('gps_history insert warning:', historyError.message);
    }
  }

  if (!device.bus_id) {
    return jsonResponse({
      ok: true,
      mode: 'unassigned',
      device_uid: device.device_uid,
      bus_id: null,
      trip_id: null,
      gps_fix: fixValid,
      updated_at: nowIso,
      message: 'Device online; assign it to a bus to stream trip locations.',
    });
  }

  if (!activeTrip) {
    return jsonResponse({
      ok: true,
      mode: 'standby',
      device_uid: device.device_uid,
      bus_id: device.bus_id,
      trip_id: null,
      gps_fix: fixValid,
      updated_at: nowIso,
      message: 'Device online; waiting for driver to start a trip.',
    });
  }

  if (!fixValid || lat === null || lng === null) {
    return jsonResponse({
      ok: true,
      mode: 'heartbeat',
      device_uid: device.device_uid,
      bus_id: device.bus_id,
      trip_id: activeTrip.id,
      gps_fix: false,
      updated_at: nowIso,
      message: 'Running trip active; device online without GPS fix yet.',
    });
  }

  const { error: locationError } = await supabaseAdmin
    .from('locations')
    .upsert(
      {
        trip_id: activeTrip.id,
        latitude: lat,
        longitude: lng,
        accuracy: derivedAccuracy,
        speed_kmph: speed,
        heading,
        satellites,
        hdop,
        source: 'hardware',
        device_id: device.device_id,
        recorded_at: recordedAt,
        updated_at: nowIso,
      },
      { onConflict: 'trip_id' },
    );

  if (locationError) {
    console.error('Failed to upsert locations:', locationError.message);
    return jsonResponse({ ok: false, error: 'Failed to save GPS location.' }, 500);
  }

  // Rule-based ETA update when next_stop and route_stops geometry are available
  if (activeTrip.next_stop) {
    const { data: busRow } = await supabaseAdmin
      .from('buses')
      .select('route_stops')
      .eq('id', device.bus_id)
      .maybeSingle();
    const stops = Array.isArray(busRow?.route_stops)
      ? (busRow.route_stops as Array<{ name: string; lat: number; lng: number }>)
      : [];
    const targetStop = stops.find(
      (s) => s.name.toLowerCase().trim() === activeTrip!.next_stop!.toLowerCase().trim(),
    );
    if (targetStop) {
      const remainingKm = haversineKm(lat, lng, targetStop.lat, targetStop.lng);
      const effectiveSpeed = speed !== null && speed >= 5 ? speed : 25;
      const delayMin = Math.max(0, activeTrip.delay_minutes ?? 0);
      const travelMinutes = (remainingKm / effectiveSpeed) * 60 + delayMin;
      const predictedEtaIso = new Date(Date.now() + travelMinutes * 60_000).toISOString();
      const { error: etaErr } = await supabaseAdmin.from('eta_predictions').upsert(
        {
          trip_id: activeTrip.id,
          stop_name: targetStop.name,
          predicted_eta: predictedEtaIso,
          estimated_delay_minutes: delayMin,
          remaining_distance_km: Math.round(remainingKm * 100) / 100,
          estimated_speed_kmh: Math.round(effectiveSpeed * 10) / 10,
          prediction_method: 'rule_based',
          model_version: 'rule-v1',
          confidence: speed !== null && speed >= 5 ? 'high' : 'medium',
          last_updated_at: nowIso,
        },
        { onConflict: 'trip_id,stop_name' },
      );
      if (etaErr) {
        console.warn('eta_predictions upsert warning:', etaErr.message);
      }
    }
  }

  return jsonResponse({
    ok: true,
    mode: 'tracking',
    device_uid: device.device_uid,
    bus_id: device.bus_id,
    trip_id: activeTrip.id,
    gps_fix: true,
    latitude: lat,
    longitude: lng,
    speed_kmph: speed,
    satellites,
    updated_at: nowIso,
  });
});
