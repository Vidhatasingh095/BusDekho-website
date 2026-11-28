'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('Website auth flow routes post-login and post-signup users to website.html instead of roles.html', () => {
  const cb = fs.readFileSync('dist/auth-callback.js', 'utf8');
  assert.ok(cb.includes("'website.html'"));
  assert.ok(!cb.includes("'roles.html'"));

  const backendSrc = fs.readFileSync('dist/backend.js', 'utf8');
  assert.ok(backendSrc.includes("appUrl('website.html')"));
  assert.ok(backendSrc.includes("appUrl('auth-callback.html')"));
  assert.ok(!backendSrc.includes("appUrl('roles.html')"));

  const liveSrc = fs.readFileSync('dist/live.js', 'utf8');
  assert.ok(liveSrc.includes("sessionStorage.setItem('bd-auth-return', 'website.html')"));
  assert.ok(liveSrc.includes("location.href = 'website.html'"));
  assert.ok(!liveSrc.includes("location.href = 'roles.html'"));
});

test('Phase 1 migration disables commercial flags and enables RLS', () => {
  const sql = fs.readFileSync(
    'database/migrations/20261128010000_smart_travel_foundation.sql',
    'utf8',
  );

  assert.match(sql, /'food_express', false/);
  assert.match(sql, /'medicare', false/);
  assert.match(sql, /'digital_bus_pass', false/);
  assert.match(sql, /enable row level security/);
  assert.match(sql, /journey_sharing_sessions/);
  assert.match(sql, /eta_predictions/);
});

test('Website menu reserves independent AI, Smart tools, and Coming Soon surfaces aligned with live Supabase tables', () => {
  const source = fs.readFileSync('dist/website.js', 'utf8');
  assert.ok(source.includes('BusDekho AI'));
  assert.ok(source.includes('Smart tools'));
  assert.ok(source.includes('Food Express'));
  assert.ok(source.includes('MediCare'));
  assert.ok(source.includes('Digital Bus Pass'));
  assert.ok(source.includes('/functions/v1/ai-assistant'));
  assert.ok(source.includes('eta-sim-panel'));
  assert.ok(source.includes('speechSynthesis'));
  assert.ok(source.includes('cs_subscriptions'));
  assert.ok(source.includes('lost_found_reports'));
  assert.ok(source.includes('journey_shares'));
  assert.ok(source.includes('overpass-api.de/api/interpreter'));
  assert.ok(source.includes('data.powered_by'));
});

test('Live GPS panel computes rule-based mathematical ETA when stop geometry and GPS exist', () => {
  const vm = require('node:vm');
  const liveSrc = fs.readFileSync('dist/live.js', 'utf8');
  const match = liveSrc.match(/function computeMathEta\(bus, trip, loc\) \{[\s\S]*?\n\}/);
  assert.ok(match, 'computeMathEta helper must exist in dist/live.js');
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(match[0], ctx);

  // Move ~8 km north along longitude 77.2090 (~0.07195 deg latitude)
  const eta = ctx.computeMathEta(
    { route_stops: [{ name: 'Kashmere Gate', lat: 28.67195, lng: 77.2090 }] },
    { status: 'running', next_stop: 'Kashmere Gate', delay_minutes: 4 },
    { latitude: 28.6, longitude: 77.2090, speed_kmph: 30 },
  );
  assert.ok(eta);
  assert.ok(Math.abs(eta.remainingKm - 8.0) < 0.05);
  assert.ok(Math.abs(eta.etaMinutes - 20.0) < 0.2);

  // Missing coordinates returns null instead of fabricating ETA
  assert.equal(ctx.computeMathEta({}, { status: 'running', next_stop: 'Unknown' }, { latitude: 28.6, longitude: 77.2 }), null);
});

test('Phase 2/3 migration and RLS harmonization remove verified_admin role_grants anti-pattern', () => {
  const sql = fs.readFileSync(
    'database/migrations/20261128020000_gps_history_and_smart_services.sql',
    'utf8',
  );
  assert.match(sql, /create table if not exists public\.gps_history/);
  assert.match(sql, /create table if not exists public\.lost_found_items/);
  assert.match(sql, /eta_predictions_trip_stop_uidx/);
  assert.match(sql, /\(select auth\.uid\(\)\)/);
  assert.doesNotMatch(sql, /auth\.role\(\)/);

  const rlsFix = fs.readFileSync(
    'database/migrations/20261128030000_harmonize_smart_features_rls.sql',
    'utf8',
  );
  assert.match(rlsFix, /app_metadata/);
  assert.doesNotMatch(rlsFix, /role\s*=\s*'verified_admin'/);

  const mobileSmartSql = fs.readFileSync(
    '../BusDekho_Mobile_App_Source_Code/supabase/migrations/20261128000000_smart_features.sql',
    'utf8',
  );
  assert.match(mobileSmartSql, /app_metadata/);
  assert.doesNotMatch(mobileSmartSql, /role\s*=\s*'verified_admin'/);
});

test('AI assistant and GPS update Edge Functions enforce scoped access and history', () => {
  const aiFn = fs.readFileSync('supabase/functions/ai-assistant/index.ts', 'utf8');
  for (const fnName of [
    'search_buses',
    'get_bus_location',
    'predict_eta',
    'get_route_details',
    'get_bus_fare',
    'get_delay_status',
    'plan_journey',
    'get_nearby_services',
  ]) {
    assert.ok(aiFn.includes(fnName), `ai-assistant must define ${fnName}`);
  }
  assert.ok(aiFn.includes('auth.getUser()'));

  const gpsFn = fs.readFileSync('supabase/functions/gps-update/index.ts', 'utf8');
  assert.ok(gpsFn.includes('verify_gps_device_token'));
  assert.ok(gpsFn.includes("from('gps_history')"));
  assert.ok(gpsFn.includes("from('eta_predictions')"));
});
