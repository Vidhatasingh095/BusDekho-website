// Supabase Edge Function: ai-assistant
// Authenticated, tool-scoped BusDekho AI Assistant.
// Never grants unrestricted DB access to an LLM; all data comes from 8 fixed
// backend functions executed with the caller's Supabase JWT (RLS enforced).

import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

interface AssistantRequest {
  action?: string;
  query?: string;
  language?: 'en' | 'hi';
  latitude?: number;
  longitude?: number;
  share_token?: string;
}

interface BusRow {
  id: string;
  plate: string;
  route: string;
  status: string;
  capacity?: number;
  route_stops?: Array<{ name: string; lat: number; lng: number }>;
  route_shape?: Array<[number, number]>;
}

interface TripRow {
  id: string;
  bus_id: string;
  status: string;
  next_stop: string | null;
  last_stop: string | null;
  next_arrival_at: string | null;
  delay_minutes: number | null;
  route_update: string | null;
  status_updated_at: string | null;
}

interface LocationRow {
  trip_id: string;
  latitude: number;
  longitude: number;
  speed_kmph: number | null;
  heading: number | null;
  source: string | null;
  updated_at: string;
}

interface EtaPredictionRow {
  trip_id: string;
  stop_name: string;
  predicted_eta: string | null;
  estimated_delay_minutes: number | null;
  remaining_distance_km: number | null;
  estimated_speed_kmh: number | null;
  prediction_method: string;
  confidence: string | null;
  last_updated_at: string;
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

function computeRuleBasedEta(params: {
  remainingDistanceKm: number;
  estimatedSpeedKmh: number;
  delayMinutes?: number;
  stopWaitMinutes?: number;
}) {
  const safeDistance = Math.max(0, params.remainingDistanceKm);
  const safeSpeed = Math.max(5, Math.min(120, params.estimatedSpeedKmh || 25));
  const delayMin = Math.max(0, params.delayMinutes ?? 0);
  const waitMin = Math.max(0, params.stopWaitMinutes ?? 0);
  const travelMinutes = (safeDistance / safeSpeed) * 60;
  const totalMinutes = Math.round((travelMinutes + delayMin + waitMin) * 10) / 10;
  return {
    travel_minutes: Math.round(travelMinutes * 10) / 10,
    delay_minutes: delayMin,
    stop_wait_minutes: waitMin,
    predicted_minutes: totalMinutes,
    estimated_arrival_iso: new Date(Date.now() + totalMinutes * 60_000).toISOString(),
  };
}

function normalizeQuery(text: string): string {
  return text.toLowerCase().trim();
}

function matchBus(bus: BusRow, query: string): boolean {
  const q = normalizeQuery(query);
  if (!q) return true;
  const stopsText = Array.isArray(bus.route_stops)
    ? bus.route_stops.map((s) => s.name || '').join(' ').toLowerCase()
    : '';
  const hay = `${bus.plate} ${bus.route} ${stopsText}`.toLowerCase();
  const tokens = q.split(/\s+/).filter((t) => t.length >= 2);
  return hay.includes(q) || tokens.some((tok) => hay.includes(tok));
}

// ---------------------------------------------------------------------------
// 8 Scoped Backend Functions (RLS-enforced via caller Supabase client)
// ---------------------------------------------------------------------------

async function search_buses(client: SupabaseClient, query: string) {
  const { data: buses, error } = await client
    .from('buses')
    .select('id, plate, route, status, capacity, route_stops')
    .eq('status', 'active')
    .limit(50);
  if (error) throw new Error(error.message);

  const list = (buses ?? []) as BusRow[];
  const filtered = query ? list.filter((b) => matchBus(b, query)) : list;
  return {
    count: filtered.length,
    buses: filtered.slice(0, 10).map((b) => ({
      id: b.id,
      plate: b.plate,
      route: b.route,
      capacity: b.capacity,
      stops_count: Array.isArray(b.route_stops) ? b.route_stops.length : 0,
    })),
  };
}

async function get_bus_location(client: SupabaseClient, busQuery = '') {
  const [{ data: buses, error: bErr }, { data: trips, error: tErr }, { data: locs, error: lErr }] =
    await Promise.all([
      client.from('buses').select('id, plate, route, status').eq('status', 'active'),
      client
        .from('trips')
        .select('id, bus_id, status, next_stop, last_stop, next_arrival_at, delay_minutes, status_updated_at')
        .eq('status', 'running'),
      client
        .from('locations')
        .select('trip_id, latitude, longitude, speed_kmph, heading, source, updated_at')
        .order('updated_at', { ascending: false }),
    ]);

  if (bErr) throw new Error(bErr.message);
  if (tErr) throw new Error(tErr.message);
  if (lErr) throw new Error(lErr.message);

  const busList = (buses ?? []) as BusRow[];
  const tripList = (trips ?? []) as TripRow[];
  const locList = (locs ?? []) as LocationRow[];

  const matched = tripList
    .map((trip) => {
      const bus = busList.find((b) => b.id === trip.bus_id);
      const loc = locList.find((l) => l.trip_id === trip.id);
      if (!bus) return null;
      if (busQuery && !matchBus(bus, busQuery)) return null;
      const ageSec = loc ? Math.round((Date.now() - Date.parse(loc.updated_at)) / 1000) : null;
      const freshness = ageSec === null ? 'unavailable' : ageSec <= 120 ? 'live' : 'stale';
      return {
        bus_id: bus.id,
        plate: bus.plate,
        route: bus.route,
        trip_id: trip.id,
        next_stop: trip.next_stop,
        last_stop: trip.last_stop,
        freshness,
        age_seconds: ageSec,
        location: loc
          ? {
              latitude: loc.latitude,
              longitude: loc.longitude,
              speed_kmph: loc.speed_kmph,
              heading: loc.heading,
              source: loc.source,
              updated_at: loc.updated_at,
            }
          : null,
      };
    })
    .filter(Boolean);

  return { running_trips_count: matched.length, locations: matched.slice(0, 6) };
}

async function predict_eta(client: SupabaseClient, busQuery = '', stopName = '') {
  const [{ data: buses }, { data: trips }, { data: locs }, { data: preds }] = await Promise.all([
    client.from('buses').select('id, plate, route, status, route_stops').eq('status', 'active'),
    client
      .from('trips')
      .select('id, bus_id, status, next_stop, next_arrival_at, delay_minutes, status_updated_at')
      .eq('status', 'running'),
    client.from('locations').select('trip_id, latitude, longitude, speed_kmph, updated_at'),
    client
      .from('eta_predictions')
      .select('trip_id, stop_name, predicted_eta, estimated_delay_minutes, remaining_distance_km, estimated_speed_kmh, prediction_method, confidence, last_updated_at')
      .order('last_updated_at', { ascending: false }),
  ]);

  const busList = (buses ?? []) as BusRow[];
  const tripList = (trips ?? []) as TripRow[];
  const locList = (locs ?? []) as LocationRow[];
  const predList = (preds ?? []) as EtaPredictionRow[];

  const aiEngineUrl = Deno.env.get('AI_ENGINE_URL')?.trim();
  const aiEngineKey = Deno.env.get('AI_ENGINE_API_KEY')?.trim();

  const results = [];
  for (const trip of tripList) {
    const bus = busList.find((b) => b.id === trip.bus_id);
    if (!bus) continue;
    if (busQuery && !matchBus(bus, busQuery)) continue;

    const loc = locList.find((l) => l.trip_id === trip.id);
    const targetStop = stopName || trip.next_stop || '';
    const storedPred = predList.find(
      (p) => p.trip_id === trip.id && (!targetStop || p.stop_name.toLowerCase() === targetStop.toLowerCase()),
    );

    const stopObj = Array.isArray(bus.route_stops)
      ? bus.route_stops.find((s) => targetStop && s.name.toLowerCase().includes(targetStop.toLowerCase()))
      : undefined;

    let etaSummary: Record<string, unknown> = {
      bus_id: bus.id,
      plate: bus.plate,
      route: bus.route,
      stop_name: targetStop || null,
      method: 'unavailable',
      eta_minutes: null,
      predicted_eta: null,
      delay_minutes: trip.delay_minutes ?? null,
    };

    if (loc && stopObj && Date.now() - Date.parse(loc.updated_at) <= 180_000) {
      const distKm = haversineKm(loc.latitude, loc.longitude, stopObj.lat, stopObj.lng);
      const speedKmh = loc.speed_kmph && loc.speed_kmph >= 5 ? loc.speed_kmph : 28;
      const delayMin = trip.delay_minutes ?? 0;

      // Optional ML service call if AI_ENGINE_URL is configured
      let mlMinutes: number | null = null;
      if (aiEngineUrl) {
        try {
          const mlRes = await fetch(`${aiEngineUrl.replace(/\/$/, '')}/predict/eta`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(aiEngineKey ? { 'x-api-key': aiEngineKey } : {}),
            },
            body: JSON.stringify({
              remaining_distance_km: Math.round(distKm * 100) / 100,
              estimated_speed_kmh: speedKmh,
              delay_minutes: delayMin,
              stop_wait_minutes: 1,
            }),
            signal: AbortSignal.timeout(2500),
          });
          if (mlRes.ok) {
            const mlJson = await mlRes.json();
            if (typeof mlJson?.predicted_eta_minutes === 'number') {
              mlMinutes = mlJson.predicted_eta_minutes;
            }
          }
        } catch {
          // Fall back to deterministic rule-based ETA
        }
      }

      const rule = computeRuleBasedEta({
        remainingDistanceKm: distKm,
        estimatedSpeedKmh: speedKmh,
        delayMinutes: delayMin,
        stopWaitMinutes: 1,
      });

      const finalMin = mlMinutes ?? rule.predicted_minutes;
      etaSummary = {
        ...etaSummary,
        method: mlMinutes !== null ? 'ml_model' : 'rule_based',
        remaining_distance_km: Math.round(distKm * 100) / 100,
        estimated_speed_kmh: Math.round(speedKmh * 10) / 10,
        eta_minutes: finalMin,
        predicted_eta: new Date(Date.now() + finalMin * 60_000).toISOString(),
        confidence: loc.speed_kmph && loc.speed_kmph >= 5 ? 'high' : 'medium',
      };
    } else if (storedPred && storedPred.predicted_eta) {
      const diffMin = Math.max(0, Math.round((Date.parse(storedPred.predicted_eta) - Date.now()) / 60_000));
      etaSummary = {
        ...etaSummary,
        stop_name: storedPred.stop_name,
        method: storedPred.prediction_method,
        eta_minutes: diffMin,
        predicted_eta: storedPred.predicted_eta,
        remaining_distance_km: storedPred.remaining_distance_km,
        confidence: storedPred.confidence ?? 'medium',
      };
    } else if (trip.next_arrival_at) {
      const diffMin = Math.max(0, Math.round((Date.parse(trip.next_arrival_at) - Date.now()) / 60_000));
      etaSummary = {
        ...etaSummary,
        method: 'driver_reported',
        eta_minutes: diffMin,
        predicted_eta: trip.next_arrival_at,
        confidence: 'medium',
      };
    }

    results.push(etaSummary);
  }

  return { count: results.length, predictions: results.slice(0, 6) };
}

async function get_route_details(client: SupabaseClient, busQuery = '') {
  const { data: buses, error } = await client
    .from('buses')
    .select('id, plate, route, status, capacity, route_stops, route_shape')
    .eq('status', 'active')
    .limit(30);
  if (error) throw new Error(error.message);

  const matched = ((buses ?? []) as BusRow[])
    .filter((b) => !busQuery || matchBus(b, busQuery))
    .slice(0, 5)
    .map((b) => ({
      id: b.id,
      plate: b.plate,
      route: b.route,
      capacity: b.capacity,
      stops: Array.isArray(b.route_stops) ? b.route_stops.map((s) => s.name) : [],
      has_geometry: Array.isArray(b.route_shape) && b.route_shape.length > 1,
    }));

  return { count: matched.length, routes: matched };
}

async function get_bus_fare(client: SupabaseClient, busQuery = '') {
  const searched = await search_buses(client, busQuery);
  return {
    fare_stored_in_backend: false,
    matched_buses: searched.buses.map((b) => ({ plate: b.plate, route: b.route })),
    note: 'Live fare tables are not stored in the Supabase backend yet. Refer to operator-verified fares or the website illustrative fare planner.',
  };
}

async function get_delay_status(client: SupabaseClient, busQuery = '') {
  const [{ data: buses, error: bErr }, { data: trips, error: tErr }] = await Promise.all([
    client.from('buses').select('id, plate, route, status').eq('status', 'active'),
    client
      .from('trips')
      .select('id, bus_id, status, next_stop, delay_minutes, route_update, status_updated_at')
      .eq('status', 'running'),
  ]);
  if (bErr) throw new Error(bErr.message);
  if (tErr) throw new Error(tErr.message);

  const busList = (buses ?? []) as BusRow[];
  const items = ((trips ?? []) as TripRow[])
    .map((trip) => {
      const bus = busList.find((b) => b.id === trip.bus_id);
      if (!bus) return null;
      if (busQuery && !matchBus(bus, busQuery)) return null;
      return {
        plate: bus.plate,
        route: bus.route,
        next_stop: trip.next_stop,
        delay_minutes: trip.delay_minutes,
        route_update: trip.route_update,
        status_updated_at: trip.status_updated_at,
      };
    })
    .filter(Boolean);

  return { count: items.length, delays: items.slice(0, 6) };
}

async function plan_journey(client: SupabaseClient, origin = '', destination = '') {
  const { data: buses, error } = await client
    .from('buses')
    .select('id, plate, route, status, route_stops')
    .eq('status', 'active')
    .limit(50);
  if (error) throw new Error(error.message);

  const orig = normalizeQuery(origin);
  const dest = normalizeQuery(destination);
  const matches = ((buses ?? []) as BusRow[]).filter((b) => {
    const stopsText = Array.isArray(b.route_stops)
      ? b.route_stops.map((s) => s.name).join(' ').toLowerCase()
      : '';
    const hay = `${b.plate} ${b.route} ${stopsText}`.toLowerCase();
    const okOrig = !orig || hay.includes(orig);
    const okDest = !dest || hay.includes(dest);
    return okOrig && okDest;
  });

  return {
    origin: origin || null,
    destination: destination || null,
    count: matches.length,
    options: matches.slice(0, 8).map((b) => ({
      id: b.id,
      plate: b.plate,
      route: b.route,
      stops: Array.isArray(b.route_stops) ? b.route_stops.map((s) => s.name) : [],
    })),
  };
}

async function get_nearby_services(latitude?: number, longitude?: number, radiusM = 1500) {
  if (typeof latitude !== 'number' || typeof longitude !== 'number') {
    return {
      available: false,
      reason: 'Coordinates were not supplied. Enable location permission to look up nearby stops and facilities.',
      services: [],
    };
  }
  const clampedRadius = Math.max(200, Math.min(5000, Math.round(radiusM)));
  const overpassQuery = `[out:json][timeout:4];(node["highway"="bus_stop"](around:${clampedRadius},${latitude},${longitude});node["amenity"~"hospital|pharmacy|clinic"](around:${clampedRadius},${latitude},${longitude}););out center 10;`;
  try {
    const res = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
      body: `data=${encodeURIComponent(overpassQuery)}`,
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) throw new Error(`OSM HTTP ${res.status}`);
    const data = await res.json();
    const elements = Array.isArray(data?.elements) ? data.elements : [];
    const services = elements.slice(0, 10).map((el: Record<string, unknown>) => {
      const tags = (el.tags ?? {}) as Record<string, string>;
      const lat = Number(el.lat);
      const lon = Number(el.lon);
      return {
        name: tags.name || tags.highway || tags.amenity || 'Nearby service',
        category: tags.highway === 'bus_stop' ? 'bus_stop' : tags.amenity || 'facility',
        distance_km: Number.isFinite(lat) && Number.isFinite(lon)
          ? Math.round(haversineKm(latitude, longitude, lat, lon) * 100) / 100
          : null,
      };
    });
    return { available: true, count: services.length, services };
  } catch {
    return {
      available: false,
      reason: 'OpenStreetMap nearby service lookup timed out or is unavailable right now.',
      services: [],
    };
  }
}

// ---------------------------------------------------------------------------
// Intent Router + Optional Gemini Tool-Calling
// ---------------------------------------------------------------------------

function detectDeterministicTool(query: string, lat?: number, lng?: number) {
  const q = normalizeQuery(query);
  if (/near|paas|nearby|hospital|stop near|bus stop/.test(q) && typeof lat === 'number' && typeof lng === 'number') {
    return { fn: 'get_nearby_services', args: { latitude: lat, longitude: lng } };
  }
  if (/fare|kiraya|kitna paisa|cost|ticket price|sasti/.test(q)) {
    return { fn: 'get_bus_fare', args: { bus_query: query } };
  }
  if (/delay|late|deri|status update|traffic/.test(q)) {
    return { fn: 'get_delay_status', args: { bus_query: '' } };
  }
  if (/eta|kab|kitni der|time|arrival|aayegi|aaegi|pahunchegi/.test(q)) {
    return { fn: 'predict_eta', args: { bus_query: '' } };
  }
  if (/plan|kaise jau|from .* to |se .* tak|jana hai|jaana hai/.test(q)) {
    const m = q.match(/(?:from|se)\s+([a-z0-9\s-]+?)\s+(?:to|tak)\s+([a-z0-9\s-]+)/i);
    if (m) {
      return { fn: 'plan_journey', args: { origin: m[1].trim(), destination: m[2].trim() } };
    }
    return { fn: 'search_buses', args: { query } };
  }
  if (/route|stops|list|available buses/.test(q)) {
    return { fn: 'get_route_details', args: { bus_query: '' } };
  }
  return { fn: 'get_bus_location', args: { bus_query: '' } };
}

async function runTool(
  fn: string,
  args: Record<string, unknown>,
  client: SupabaseClient,
  fallbackLat?: number,
  fallbackLng?: number,
) {
  switch (fn) {
    case 'search_buses':
      return await search_buses(client, String(args.query ?? ''));
    case 'get_bus_location':
      return await get_bus_location(client, String(args.bus_query ?? ''));
    case 'predict_eta':
      return await predict_eta(client, String(args.bus_query ?? ''), String(args.stop_name ?? ''));
    case 'get_route_details':
      return await get_route_details(client, String(args.bus_query ?? ''));
    case 'get_bus_fare':
      return await get_bus_fare(client, String(args.bus_query ?? ''));
    case 'get_delay_status':
      return await get_delay_status(client, String(args.bus_query ?? ''));
    case 'plan_journey':
      return await plan_journey(client, String(args.origin ?? ''), String(args.destination ?? ''));
    case 'get_nearby_services':
      return await get_nearby_services(
        typeof args.latitude === 'number' ? args.latitude : fallbackLat,
        typeof args.longitude === 'number' ? args.longitude : fallbackLng,
      );
    default:
      throw new Error(`Unsupported tool function: ${fn}`);
  }
}

function formatDeterministicReply(fn: string, data: Record<string, unknown>, lang: 'en' | 'hi'): string {
  const hi = lang === 'hi';
  if (fn === 'get_bus_fare') {
    return hi
      ? 'लाइव किराया डेटा अभी अधिकृत Supabase बैकेंड में उपलब्ध नहीं है। अनुमानित किराए के लिए कृपया वेबसाइट का बजट/किराया प्लानर देखें।'
      : 'Live fare tables are not stored in the authorized Supabase backend yet. Please use the website illustrative fare planner or confirm with the operator.';
  }
  if (fn === 'predict_eta') {
    const preds = (data.predictions as Array<Record<string, unknown>>) ?? [];
    if (preds.length === 0) {
      return hi ? 'अभी कोई चलती हुई ट्रिप नहीं मिली, इसलिए ETA उपलब्ध नहीं है।' : 'No running trips were found, so ETA is currently unavailable.';
    }
    return preds
      .map((p) => {
        const stop = p.stop_name ? `${hi ? 'स्टॉप' : 'Stop'}: ${p.stop_name}` : hi ? 'अगला स्टॉप उपलब्ध नहीं' : 'Next stop unavailable';
        const etaText =
          p.eta_minutes !== null && p.eta_minutes !== undefined
            ? `${p.eta_minutes} min (${p.method})`
            : hi
              ? 'आगमन समय उपलब्ध नहीं'
              : 'ETA unavailable';
        const delayText = p.delay_minutes !== null && p.delay_minutes !== undefined ? `${p.delay_minutes} min` : hi ? 'उपलब्ध नहीं' : 'unavailable';
        return `${p.plate} (${p.route}) — ${stop} | ETA: ${etaText} | ${hi ? 'विलंब' : 'Delay'}: ${delayText}`;
      })
      .join('\n');
  }
  if (fn === 'get_bus_location') {
    const locs = (data.locations as Array<Record<string, unknown>>) ?? [];
    if (locs.length === 0) {
      return hi ? 'अभी कोई चलती हुई बस ट्रिप नहीं मिली।' : 'No active running bus trips were found in the backend.';
    }
    return locs
      .map((l) => {
        const freshLabel =
          l.freshness === 'live'
            ? hi
              ? 'लाइव GPS उपलब्ध'
              : 'Live GPS'
            : l.freshness === 'stale'
              ? hi
                ? 'पुरानी लोकेशन'
                : 'Last known (stale)'
              : hi
                ? 'GPS लोकेशन उपलब्ध नहीं'
                : 'GPS unavailable';
        const loc = l.location as Record<string, unknown> | null;
        const speed = loc?.speed_kmph !== null && loc?.speed_kmph !== undefined ? ` · ${loc.speed_kmph} km/h` : '';
        return `${l.plate} (${l.route}) — ${freshLabel}${speed}${l.next_stop ? ` · ${hi ? 'अगला स्टॉप' : 'Next'}: ${l.next_stop}` : ''}`;
      })
      .join('\n');
  }
  if (fn === 'get_delay_status') {
    const delays = (data.delays as Array<Record<string, unknown>>) ?? [];
    if (delays.length === 0) {
      return hi ? 'अभी किसी चलती बस का विलंब डेटा उपलब्ध नहीं है।' : 'No running trip delay records are currently available.';
    }
    return delays
      .map((d) => `${d.plate} (${d.route}) — ${hi ? 'विलंब' : 'Delay'}: ${d.delay_minutes ?? 0} min${d.route_update ? ` (${d.route_update})` : ''}`)
      .join('\n');
  }
  if (fn === 'get_route_details' || fn === 'search_buses' || fn === 'plan_journey') {
    const items = ((data.routes ?? data.buses ?? data.options) as Array<Record<string, unknown>>) ?? [];
    if (items.length === 0) {
      return hi ? 'बैकेंड में इस खोज से मेल खाने वाली कोई सक्रिय बस नहीं मिली।' : 'No active buses in the backend matched your route query.';
    }
    return items.map((r) => `${r.plate} — ${r.route}`).join('\n');
  }
  if (fn === 'get_nearby_services') {
    const services = (data.services as Array<Record<string, unknown>>) ?? [];
    if (!data.available || services.length === 0) {
      return String(data.reason || (hi ? 'आसपास की सेवाएं उपलब्ध नहीं हैं।' : 'No nearby services found.'));
    }
    return services.map((s) => `${s.name} (${s.category}) — ${s.distance_km ?? '?'} km`).join('\n');
  }
  return JSON.stringify(data);
}

async function askGeminiWithTools(
  query: string,
  lang: 'en' | 'hi',
  client: SupabaseClient,
  lat?: number,
  lng?: number,
): Promise<{ reply: string; tool_used: string; data: Record<string, unknown> } | null> {
  const apiKey = Deno.env.get('GEMINI_API_KEY')?.trim();
  if (!apiKey) return null;

  const toolDeclarations = [
    { name: 'search_buses', description: 'Search active buses by plate, route, or stop.', parameters: { type: 'OBJECT', properties: { query: { type: 'STRING' } } } },
    { name: 'get_bus_location', description: 'Get live GPS status and coordinates for running trips.', parameters: { type: 'OBJECT', properties: { bus_query: { type: 'STRING' } } } },
    { name: 'predict_eta', description: 'Predict ETA for running buses using distance, speed, and delay.', parameters: { type: 'OBJECT', properties: { bus_query: { type: 'STRING' }, stop_name: { type: 'STRING' } } } },
    { name: 'get_route_details', description: 'Get route and stop details for active buses.', parameters: { type: 'OBJECT', properties: { bus_query: { type: 'STRING' } } } },
    { name: 'get_bus_fare', description: 'Check authorized backend fare information.', parameters: { type: 'OBJECT', properties: { bus_query: { type: 'STRING' } } } },
    { name: 'get_delay_status', description: 'Get delay minutes and driver route updates for running trips.', parameters: { type: 'OBJECT', properties: { bus_query: { type: 'STRING' } } } },
    { name: 'plan_journey', description: 'Find active buses matching origin and destination.', parameters: { type: 'OBJECT', properties: { origin: { type: 'STRING' }, destination: { type: 'STRING' } } } },
    { name: 'get_nearby_services', description: 'Find nearby bus stops, hospitals, or pharmacies around user coordinates.', parameters: { type: 'OBJECT', properties: { latitude: { type: 'NUMBER' }, longitude: { type: 'NUMBER' } } } },
  ];

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
  const systemInstruction = `You are BusDekho AI, a strictly grounded transit assistant. Reply concisely in ${lang === 'hi' ? 'Hindi (Devanagari or simple Hinglish)' : 'English'}. NEVER invent bus locations, ETAs, delays, or fares. Always call one of the provided tools to fetch real Supabase data and state clearly if data is unavailable.`;

  try {
    const firstRes = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: systemInstruction }] },
        contents: [{ role: 'user', parts: [{ text: query }] }],
        tools: [{ function_declarations: toolDeclarations }],
      }),
      signal: AbortSignal.timeout(6000),
    });
    if (!firstRes.ok) return null;
    const firstJson = await firstRes.json();
    const parts = firstJson?.candidates?.[0]?.content?.parts ?? [];
    const fnCall = parts.find((p: Record<string, unknown>) => p.functionCall)?.functionCall as
      | { name: string; args?: Record<string, unknown> }
      | undefined;

    if (!fnCall) {
      const directText = parts.map((p: Record<string, unknown>) => p.text).filter(Boolean).join('\n').trim();
      if (!directText) return null;
      return { reply: directText, tool_used: 'gemini_direct', data: {} };
    }

    const toolOutput = (await runTool(fnCall.name, fnCall.args ?? {}, client, lat, lng)) as Record<string, unknown>;

    const secondRes = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: systemInstruction }] },
        contents: [
          { role: 'user', parts: [{ text: query }] },
          { role: 'model', parts: [{ functionCall: fnCall }] },
          {
            role: 'user',
            parts: [{ functionResponse: { name: fnCall.name, response: toolOutput } }],
          },
        ],
      }),
      signal: AbortSignal.timeout(6000),
    });
    if (!secondRes.ok) {
      return {
        reply: formatDeterministicReply(fnCall.name, toolOutput, lang),
        tool_used: fnCall.name,
        data: toolOutput,
      };
    }
    const secondJson = await secondRes.json();
    const replyParts = secondJson?.candidates?.[0]?.content?.parts ?? [];
    const replyText = replyParts.map((p: Record<string, unknown>) => p.text).filter(Boolean).join('\n').trim();
    return {
      reply: replyText || formatDeterministicReply(fnCall.name, toolOutput, lang),
      tool_used: fnCall.name,
      data: toolOutput,
    };
  } catch {
    return null;
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ ok: false, error: 'Method not allowed. Use POST.' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? Deno.env.get('SUPABASE_PUBLISHABLE_KEY');
  if (!supabaseUrl || !anonKey) {
    return jsonResponse({ ok: false, error: 'Server Supabase configuration missing.' }, 500);
  }

  let body: AssistantRequest;
  try {
    const raw = await req.text();
    if (!raw || raw.length > 8192) {
      return jsonResponse({ ok: false, error: 'Request body must be non-empty JSON under 8KB.' }, 400);
    }
    body = JSON.parse(raw) as AssistantRequest;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return jsonResponse({ ok: false, error: 'JSON body must be an object.' }, 400);
    }
  } catch {
    return jsonResponse({ ok: false, error: 'Malformed JSON body.' }, 400);
  }

  // Optional non-PII live journey share lookup by expiring share token
  if (body.action === 'resolve_share') {
    const token = typeof body.share_token === 'string' ? body.share_token.trim() : '';
    if (!token || token.length < 12 || token.length > 256) {
      return jsonResponse({ ok: false, error: 'Valid share_token is required.' }, 400);
    }
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!serviceRoleKey) {
      return jsonResponse({ ok: false, error: 'Share lookup unavailable.' }, 503);
    }
    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const tokenHash = await sha256Hex(token);
    const { data: shareRow, error: shareErr } = await adminClient
      .from('journey_sharing_sessions')
      .select('trip_id, status, expires_at')
      .eq('share_token_hash', tokenHash)
      .maybeSingle();
    if (shareErr || !shareRow) {
      return jsonResponse({ ok: false, error: 'Shared journey not found.' }, 404);
    }
    if (shareRow.status !== 'active' || Date.parse(shareRow.expires_at) <= Date.now()) {
      return jsonResponse({ ok: false, error: 'Shared journey link has expired or been revoked.' }, 410);
    }
    const { data: trip } = await adminClient
      .from('trips')
      .select('id, bus_id, status, next_stop, next_arrival_at, delay_minutes')
      .eq('id', shareRow.trip_id)
      .maybeSingle();
    const { data: bus } = trip
      ? await adminClient.from('buses').select('plate, route').eq('id', trip.bus_id).maybeSingle()
      : { data: null };
    const { data: loc } = trip
      ? await adminClient
          .from('locations')
          .select('latitude, longitude, speed_kmph, updated_at')
          .eq('trip_id', trip.id)
          .maybeSingle()
      : { data: null };

    return jsonResponse({
      ok: true,
      expires_at: shareRow.expires_at,
      trip_status: trip?.status ?? 'unknown',
      plate: bus?.plate ?? null,
      route: bus?.route ?? null,
      next_stop: trip?.next_stop ?? null,
      next_arrival_at: trip?.next_arrival_at ?? null,
      delay_minutes: trip?.delay_minutes ?? null,
      location: loc ?? null,
    });
  }

  // Authenticate caller JWT and enforce RLS on all assistant queries
  const authHeader = req.headers.get('authorization')?.trim() ?? '';
  if (!authHeader.toLowerCase().startsWith('bearer ')) {
    return jsonResponse({ ok: false, error: 'Sign-in required to query authorized live bus data.' }, 401);
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData?.user) {
    return jsonResponse({ ok: false, error: 'Invalid or expired user session.' }, 401);
  }

  const query = typeof body.query === 'string' ? body.query.trim() : '';
  if (!query || query.length > 500) {
    return jsonResponse({ ok: false, error: 'Query must be between 1 and 500 characters.' }, 400);
  }
  const lang: 'en' | 'hi' = body.language === 'hi' ? 'hi' : 'en';
  const lat = typeof body.latitude === 'number' && Number.isFinite(body.latitude) ? body.latitude : undefined;
  const lng = typeof body.longitude === 'number' && Number.isFinite(body.longitude) ? body.longitude : undefined;

  try {
    const geminiResult = await askGeminiWithTools(query, lang, userClient, lat, lng);
    if (geminiResult) {
      return jsonResponse({
        ok: true,
        provider: 'gemini',
        powered_by: 'gemini-2.5-flash',
        tool_used: geminiResult.tool_used,
        intent: geminiResult.tool_used,
        reply: geminiResult.reply,
        data: geminiResult.data,
      });
    }

    const intent = detectDeterministicTool(query, lat, lng);
    const data = (await runTool(intent.fn, intent.args, userClient, lat, lng)) as Record<string, unknown>;
    const reply = formatDeterministicReply(intent.fn, data, lang);

    return jsonResponse({
      ok: true,
      provider: 'deterministic',
      powered_by: 'rule-based-nlp',
      tool_used: intent.fn,
      intent: intent.fn,
      reply,
      data,
    });
  } catch (err) {
    console.error('ai-assistant execution error:', err);
    return jsonResponse({ ok: false, error: 'Failed to retrieve authorized transit data.' }, 500);
  }
});
