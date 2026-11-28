const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const { webcrypto } = require('node:crypto');

function loadBackend({ withWebSocket = false } = {}) {
  const code = fs.readFileSync('dist/backend.js', 'utf8');
  const storage = () => {
    const m = new Map();
    return {
      getItem: (k) => m.get(k) || null,
      setItem: (k, v) => m.set(k, v),
      removeItem: (k) => m.delete(k),
    };
  };
  const sockets = [];
  class MockWebSocket {
    static OPEN = 1;
    constructor(url) {
      this.url = url;
      this.readyState = MockWebSocket.OPEN;
      this.sent = [];
      sockets.push(this);
      queueMicrotask(() => this.onopen && this.onopen());
    }
    send(msg) {
      this.sent.push(JSON.parse(msg));
    }
    close() {
      this.readyState = 3;
      this.onclose && this.onclose();
    }
  }

  const c = {
    window: { addEventListener() {} },
    sessionStorage: storage(),
    localStorage: storage(),
    crypto: webcrypto,
    TextEncoder,
    URL,
    URLSearchParams,
    Uint8Array,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
    location: { origin: 'https://bus.example', search: '', pathname: '/roles.html', assign() {} },
    history: { replaceState() {} },
    fetch: async (u, o) => ({ ok: true, json: async () => ({ url: u, method: o.method, body: o.body }) }),
    ...(withWebSocket ? { WebSocket: MockWebSocket } : {}),
  };
  vm.createContext(c);
  vm.runInContext(code, c);
  return { c, bd: c.window.BD, sockets };
}

function loadLive() {
  const code = fs.readFileSync('dist/live.js', 'utf8');
  const noop = () => {};
  const c = {
    window: { addEventListener: noop },
    document: {
      getElementById: () => null,
      querySelectorAll: () => [],
      addEventListener: noop,
      visibilityState: 'visible',
    },
    BD: { session: null, request: async () => ({}), table: async () => [] },
    sessionStorage: { getItem: () => null, setItem: noop, removeItem: noop },
    localStorage: { getItem: () => null, setItem: noop, removeItem: noop },
    navigator: {},
    Date,
    Math,
    Number,
    String,
    Array,
    Map,
    Set,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
  };
  vm.createContext(c);
  vm.runInContext(code, c);
  return c.window.__BD_LIVE__;
}

test('BD.rpc calls PostgREST rpc endpoint', async () => {
  const { bd } = loadBackend();
  const res = await bd.rpc('register_gps_device', { p_device_uid: 'BD-01' });
  assert.match(res.url, /\/rest\/v1\/rpc\/register_gps_device$/);
  assert.equal(res.method, 'POST');
  assert.deepEqual(JSON.parse(res.body), { p_device_uid: 'BD-01' });
});

test('BD.subscribeRealtime joins postgres_changes and handles disconnection cleanly', async () => {
  const { bd, sockets } = loadBackend({ withWebSocket: true });
  const statuses = [];
  const changes = [];
  const sub = bd.subscribeRealtime({
    tables: ['locations', 'trips', 'gps_devices'],
    onStatus: (s) => statuses.push(s),
    onChange: (chg) => changes.push(chg),
  });

  await new Promise((r) => setTimeout(r, 15));
  assert.equal(sockets.length, 1);
  const join = sockets[0].sent[0];
  assert.equal(join.event, 'phx_join');
  assert.equal(join.payload.config.postgres_changes.length, 3);

  sockets[0].onmessage({
    data: JSON.stringify({
      topic: 'realtime:busdekho-live',
      event: 'phx_reply',
      payload: { status: 'ok' },
    }),
  });
  sockets[0].onmessage({
    data: JSON.stringify({
      topic: 'realtime:busdekho-live',
      event: 'postgres_changes',
      payload: { data: { table: 'locations', type: 'UPDATE', record: { trip_id: 't1', latitude: 28.61 } } },
    }),
  });

  assert.ok(statuses.includes('connected'));
  assert.equal(changes.length, 1);
  assert.equal(changes[0].record.latitude, 28.61);

  sub.close();
  assert.equal(statuses.at(-1), 'disconnected');
});

test('Hardware online/offline and location freshness thresholds behave accurately', () => {
  const live = loadLive();
  const now = Date.UTC(2026, 10, 27, 0, 0, 0);

  live.state.buses = [{ id: 'b1', plate: 'DL1P-1001', route: 'A to B', status: 'active' }];
  live.state.trips = [{ id: 't1', bus_id: 'b1', status: 'running' }];
  live.state.locations = [
    {
      trip_id: 't1',
      latitude: 28.6139,
      longitude: 77.209,
      speed_kmph: 32.5,
      satellites: 8,
      source: 'hardware',
      updated_at: new Date(now - 10_000).toISOString(),
    },
  ];
  live.state.devices = [
    {
      id: 'd1',
      bus_id: 'b1',
      device_uid: 'BD-ESP8266-01',
      status: 'active',
      last_seen_at: new Date(now - 10_000).toISOString(),
      last_fix_valid: true,
      last_satellites: 8,
    },
  ];

  const hwOnline = live.getHardwareInfo('b1', now);
  assert.equal(hwOnline.state, 'online');
  assert.equal(hwOnline.satellites, 8);

  const freshLive = live.getLocationFreshness(live.state.locations[0], now);
  assert.equal(freshLive.state, 'live');

  // Delayed at 60s
  live.state.devices[0].last_seen_at = new Date(now - 60_000).toISOString();
  live.state.locations[0].updated_at = new Date(now - 60_000).toISOString();
  assert.equal(live.getHardwareInfo('b1', now).state, 'delayed');
  assert.equal(live.getLocationFreshness(live.state.locations[0], now).state, 'delayed');

  // Offline & Stale at 180s
  live.state.devices[0].last_seen_at = new Date(now - 180_000).toISOString();
  live.state.locations[0].updated_at = new Date(now - 180_000).toISOString();
  assert.equal(live.getHardwareInfo('b1', now).state, 'offline');
  assert.equal(live.getLocationFreshness(live.state.locations[0], now).state, 'stale');
});

test('Realtime change handler updates locations and clears completed trip locations', () => {
  const live = loadLive();
  live.state.buses = [{ id: 'b1', plate: 'DL1P-1001', route: 'A to B' }];
  live.state.trips = [{ id: 't1', bus_id: 'b1', status: 'running' }];
  live.state.locations = [];

  live.applyRealtimeChange({
    table: 'locations',
    type: 'INSERT',
    record: { trip_id: 't1', latitude: 28.62, longitude: 77.21, source: 'hardware', satellites: 7 },
  });
  assert.equal(live.state.locations.length, 1);
  assert.equal(live.state.locations[0].latitude, 28.62);

  live.applyRealtimeChange({
    table: 'trips',
    type: 'UPDATE',
    record: { id: 't1', bus_id: 'b1', status: 'completed' },
  });
  assert.equal(live.state.trips.length, 0);
  assert.equal(live.state.locations.length, 0);
});

test('Security & isolation checks: no privileged keys or mobile modifications', () => {
  const distFiles = fs.readdirSync('dist').filter((f) => f.endsWith('.js') || f.endsWith('.html'));
  for (const file of distFiles) {
    const content = fs.readFileSync('dist/' + file, 'utf8');
    assert.ok(!/service_role/i.test(content), `${file} must not reference service_role`);
    assert.ok(!/bd_dev_[0-9a-f]{16,}/i.test(content), `${file} must not contain device tokens`);
    assert.ok(!file.startsWith('mobile-'), `must not add mobile file ${file}`);
  }
  const gitignore = fs.readFileSync('.gitignore', 'utf8');
  assert.match(gitignore, /secrets\.h/);
  assert.ok(fs.existsSync('hardware/busdekho_gps_tracker/secrets.example.h'));
  assert.ok(fs.existsSync('supabase/functions/gps-update/index.ts'));
  assert.ok(fs.existsSync('database/migrations/20261127010000_gps_hardware_tracking.sql'));
});

test('Website auth-bridge does not hijack sidebar [data-go] routes when signed in', () => {
  const bridge = fs.readFileSync('dist/auth-bridge.js', 'utf8');
  assert.ok(!bridge.includes("e.target.closest('[data-go]')"));
  assert.ok(bridge.includes("e.target.closest('.web-signin')"));
});
