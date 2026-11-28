'use strict';
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]),
  );

let roleChoice = 'user';
let authMode = 'signin';
let method = 'email';
let sentPhone = '';
let cooldown = 0;
let watch = null;
let currentUser = null;
let role = 'user';
let activeTab = 'buses';
let selectedBusId = null;
let searchTerm = '';
let followSelected = true;
let revealedToken = null;
let hardwareSchemaReady = true;

const state = {
  buses: [],
  trips: [],
  locations: [],
  saved: [],
  devices: [],
  hardwareStatuses: [],
};

const HARDWARE_ONLINE_MS = 45000;
const LOCATION_DELAY_MS = 45000;
const LOCATION_STALE_MS = 120000;

let rtSub = null;
let rtStatus = 'disconnected';
let fallbackPollTimer = null;
let relativeTickTimer = null;
let leafletMap = null;
let leafletMarkers = new Map();
let leafletRouteLayer = null;
let leafletStopsLayer = null;
let mapCenteredOnce = false;

function notify(s) {
  const n = document.getElementById('toast');
  if (n) {
    n.textContent = s;
    n.style.display = 'block';
    clearTimeout(notify._t);
    notify._t = setTimeout(() => {
      n.style.display = 'none';
    }, 6000);
  }
}

window.mountAuth = async function (root) {
  const supabaseClient = window.supabase || BD;
  const settings = await BD.request('/auth/v1/settings', 'GET', null, false).catch(() => null);
  const phoneEnabled = settings?.external?.phone === true;
  let emailDraft = '';
  let passwordDraft = '';
  let phoneDraft = '';
  let cooldownTimer;
  let isBusy = false;

  function normalizeIndianPhone(raw) {
    const cleaned = String(raw || '').replace(/[\s()-]/g, '');
    if (/^[6-9]\d{9}$/.test(cleaned)) return '+91' + cleaned;
    if (/^0[6-9]\d{9}$/.test(cleaned)) return '+91' + cleaned.slice(1);
    if (/^91[6-9]\d{9}$/.test(cleaned)) return '+' + cleaned;
    return cleaned;
  }

  function draw() {
    clearInterval(cooldownTimer);
    const phoneNotice =
      method === 'phone' && !phoneEnabled
        ? '<small class="compact">Twilio Verify is configured; enable the Phone toggle in Supabase Auth Providers to send live SMS.</small>'
        : '';
    root.innerHTML = `<section class="auth web-auth"><span class="eyebrow">WELCOME ABOARD</span><h1>${authMode === 'signup' ? 'Create your account' : 'Welcome back.'}</h1><p>${authMode === 'signup' ? 'Your everyday journey, made easier.' : 'Sign in and pick up your journey.'}</p><button type="button" class="google-button" id="google-login"><span class="google-g" aria-hidden="true">G</span>Continue with Google</button><p id="google-status" class="status compact" role="status"></p><div class="auth-divider">or use ${method === 'phone' ? 'your mobile number' : 'email'}</div><form id="web-auth-form">${method === 'phone' ? `<label for="web-identity">Mobile number (+91)</label><input id="web-identity" name="identity" type="tel" autocomplete="tel" placeholder="+91 98765 43210" required value="${esc(sentPhone || phoneDraft)}" ${sentPhone ? 'readonly' : ''}>${phoneNotice}${sentPhone ? '<label for="web-otp">6-digit SMS code</label><input id="web-otp" name="otp" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code" autofocus required>' : ''}` : `<label for="web-identity">Email address</label><input id="web-identity" name="identity" type="email" autocomplete="email" placeholder="you@example.com" value="${esc(emailDraft)}" required><label for="web-password">Password</label><div class="web-password"><input id="web-password" name="password" type="password" minlength="8" autocomplete="${authMode === 'signup' ? 'new-password' : 'current-password'}" placeholder="${authMode === 'signup' ? 'At least 8 characters' : 'Your password'}" value="${esc(passwordDraft)}" required><button type="button" class="text-button" id="web-show-password">Show</button></div>`}<label class="remember-choice"><input id="web-remember" type="checkbox" ${BD.remember ? 'checked' : ''}>Keep me signed in on this device</label><p class="status compact" id="web-auth-status" role="status"></p><button class="auth-primary" type="submit">${sentPhone ? 'Verify & continue' : method === 'phone' ? 'Send SMS OTP' : authMode === 'signup' ? 'Create account' : 'Sign in'}</button>${sentPhone ? '<div class="web-otp-tools"><button type="button" class="text-button" id="web-edit-phone">Change number</button><button type="button" class="text-button" id="web-resend"></button></div>' : ''}</form><p class="auth-switch">${authMode === 'signup' ? 'Already registered?' : 'New here?'} <button class="text-button" id="web-switch">${authMode === 'signup' ? 'Sign in' : 'Create account'}</button></p><details class="work-login" ${roleChoice === 'user' ? '' : 'open'}><summary>Driver, owner or admin login</summary><label for="web-role">Account type</label><select id="web-role">${['user', 'driver', 'owner', 'admin'].map((r) => `<option value="${r}" ${r === roleChoice ? 'selected' : ''}>${{ user: 'Passenger', driver: 'Driver', owner: 'Bus owner', admin: 'Admin' }[r]}</option>`).join('')}</select><small>Owner and driver access requires approval. Admin access is invitation-only.</small></details><button type="button" class="text-button alternative" id="web-method">Use ${method === 'email' ? 'mobile OTP (+91)' : 'email'} instead</button></section>`;
    const $ = (id) => root.querySelector('#' + id);
    const status = (s) => ($('web-auth-status').textContent = s);
    function rememberDraft() {
      if (method === 'email') {
        emailDraft = $('web-identity').value;
        passwordDraft = $('web-password').value;
      } else if (!sentPhone) {
        phoneDraft = $('web-identity').value;
      }
    }
    $('web-remember').onchange = (e) => BD.setRemember(e.target.checked);
    $('web-switch').onclick = () => {
      rememberDraft();
      authMode = authMode === 'signin' ? 'signup' : 'signin';
      if (roleChoice === 'admin' && authMode === 'signup') roleChoice = 'user';
      sentPhone = '';
      draw();
    };
    $('web-role').onchange = (e) => {
      rememberDraft();
      roleChoice = e.target.value;
      if (roleChoice === 'admin') authMode = 'signin';
      draw();
    };
    $('web-method')?.addEventListener('click', () => {
      rememberDraft();
      method = method === 'email' ? 'phone' : 'email';
      sentPhone = '';
      draw();
    });
    $('web-show-password')?.addEventListener('click', (e) => {
      const i = $('web-password');
      const show = i.type === 'password';
      i.type = show ? 'text' : 'password';
      e.target.textContent = show ? 'Hide' : 'Show';
    });
    $('web-edit-phone')?.addEventListener('click', () => {
      sentPhone = '';
      draw();
      $('web-identity').focus();
    });
    function countdown() {
      const b = $('web-resend');
      if (!b) {
        clearInterval(cooldownTimer);
        return;
      }
      const sec = Math.max(0, Math.ceil((cooldown - Date.now()) / 1000));
      b.disabled = sec > 0 || isBusy;
      b.textContent = sec ? 'Resend in ' + sec + 's' : 'Resend OTP';
    }
    if (sentPhone) {
      countdown();
      cooldownTimer = setInterval(() => {
        if (!root.isConnected) {
          clearInterval(cooldownTimer);
          return;
        }
        countdown();
      }, 1000);
      requestAnimationFrame(() => $('web-otp')?.focus());
      $('web-otp').oninput = (e) => (e.target.value = e.target.value.replace(/\D/g, '').slice(0, 6));
    }
    $('web-resend')?.addEventListener('click', async (e) => {
      if (isBusy || Date.now() < cooldown) return;
      isBusy = true;
      e.target.disabled = true;
      e.target.textContent = 'Sending…';
      try {
        const { error } = await supabaseClient.auth.signInWithOtp({
          phone: sentPhone,
          options: { shouldCreateUser: roleChoice !== 'admin' },
        });
        if (error) throw error;
        cooldown = Date.now() + 60000;
        status('New 6-digit OTP sent via SMS.');
      } catch (err) {
        status(err.message);
      } finally {
        isBusy = false;
      }
      countdown();
    });
    $('google-login').onclick = async (e) => {
      e.currentTarget.disabled = true;
      try {
        sessionStorage.setItem('bd-auth-return', 'website.html');
        sessionStorage.setItem('bd-requested-role', roleChoice);
        await BD.google();
      } catch (err) {
        $('google-status').textContent = err.message;
        $('google-login').disabled = false;
      }
    };
    $('web-auth-form').onsubmit = async (e) => {
      e.preventDefault();
      if (isBusy) return;
      const button = e.target.querySelector('.auth-primary');
      const old = button.textContent;
      isBusy = true;
      button.disabled = true;
      button.textContent = sentPhone ? 'Verifying…' : method === 'phone' ? 'Sending OTP…' : 'Please wait…';
      e.target.setAttribute('aria-busy', 'true');
      status('');
      try {
        sessionStorage.setItem('bd-auth-return', 'website.html');
        sessionStorage.setItem('bd-requested-role', roleChoice);
        if (method === 'phone') {
          if (!sentPhone) {
            const phone = normalizeIndianPhone(e.target.identity.value);
            if (!/^\+[1-9]\d{7,14}$/.test(phone)) {
              throw Error('Enter a valid 10-digit Indian mobile number (+91) or E.164 number.');
            }
            phoneDraft = e.target.identity.value.trim();
            const { error } = await supabaseClient.auth.signInWithOtp({
              phone,
              options: { shouldCreateUser: roleChoice !== 'admin' },
            });
            if (error) throw error;
            sentPhone = phone;
            cooldown = Date.now() + 60000;
            isBusy = false;
            draw();
            return;
          }
          const otp = String(e.target.otp.value || '').replace(/\D/g, '');
          if (!/^\d{6}$/.test(otp)) {
            throw Error('Enter the 6-digit SMS verification code.');
          }
          const { error } = await supabaseClient.auth.verifyOtp({
            phone: sentPhone,
            token: otp,
            type: 'sms',
          });
          if (error) throw error;
        } else if (authMode === 'signup') {
          await BD.signup(e.target.identity.value, e.target.password.value);
          passwordDraft = '';
          e.target.password.value = '';
          if (BD.session) {
            location.href = 'website.html';
            return;
          }
          status('Check your email to confirm your account, then sign in.');
          return;
        } else {
          await BD.login(e.target.identity.value, e.target.password.value);
        }
        location.href = 'website.html';
      } catch (err) {
        status(err.message);
      } finally {
        isBusy = false;
        button.disabled = false;
        button.textContent = old;
        e.target.setAttribute('aria-busy', 'false');
      }
    };
  }
  draw();
};

function formatAge(ms) {
  if (!Number.isFinite(ms) || ms < 0) return 'just now';
  const sec = Math.floor(ms / 1000);
  if (sec < 5) return 'just now';
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  const rem = sec % 60;
  if (min < 60) return rem ? `${min}m ${rem}s ago` : `${min}m ago`;
  const hr = Math.floor(min / 60);
  return `${hr}h ${min % 60}m ago`;
}

function getHardwareInfo(busId, now = Date.now()) {
  const dev = state.devices.find((d) => d.bus_id === busId);
  const statusRow = state.hardwareStatuses.find((h) => h.bus_id === busId);
  const info = dev || statusRow;
  const trip = state.trips.find((t) => t.bus_id === busId && t.status === 'running');
  const loc = trip ? state.locations.find((l) => l.trip_id === trip.id) : null;

  if (!info && loc?.source !== 'hardware') {
    return {
      assigned: false,
      state: 'unassigned',
      label: 'No hardware assigned',
      lastSeenAt: null,
      ageMs: Infinity,
      fixValid: false,
      satellites: null,
      firmware: null,
    };
  }

  const deviceStatus = dev?.status || statusRow?.device_status || 'active';
  if (deviceStatus === 'disabled') {
    return {
      assigned: true,
      state: 'disabled',
      label: 'Hardware disabled',
      lastSeenAt: info?.last_seen_at || null,
      ageMs: Infinity,
      fixValid: false,
      satellites: info?.last_satellites ?? null,
      firmware: info?.firmware_version ?? null,
    };
  }

  const seenIso = info?.last_seen_at || (loc?.source === 'hardware' ? loc.updated_at : null);
  const seenMs = seenIso ? Date.parse(seenIso) : NaN;
  const ageMs = Number.isFinite(seenMs) ? Math.max(0, now - seenMs) : Infinity;

  let hwState = 'offline';
  let label = 'Hardware offline';
  if (ageMs <= HARDWARE_ONLINE_MS) {
    hwState = 'online';
    label = 'Hardware online';
  } else if (ageMs <= LOCATION_STALE_MS) {
    hwState = 'delayed';
    label = 'Hardware signal delayed';
  }

  return {
    assigned: true,
    state: hwState,
    label,
    lastSeenAt: seenIso,
    ageMs,
    fixValid: Boolean(info?.last_fix_valid ?? (loc?.source === 'hardware')),
    satellites: loc?.source === 'hardware' && loc.satellites != null ? loc.satellites : info?.last_satellites ?? null,
    firmware: info?.firmware_version ?? null,
    deviceUid: dev?.device_uid ?? null,
  };
}

function getLocationFreshness(loc, now = Date.now()) {
  if (!loc?.updated_at) {
    return { state: 'none', ageMs: Infinity, label: 'No GPS update yet' };
  }
  const updatedMs = Date.parse(loc.updated_at);
  const ageMs = Number.isFinite(updatedMs) ? Math.max(0, now - updatedMs) : Infinity;
  if (ageMs <= LOCATION_DELAY_MS) {
    return { state: 'live', ageMs, label: 'Live' };
  }
  if (ageMs <= LOCATION_STALE_MS) {
    return { state: 'delayed', ageMs, label: 'Delayed' };
  }
  return { state: 'stale', ageMs, label: 'Stale' };
}

function getBusBundle(busId, now = Date.now()) {
  const bus = state.buses.find((b) => b.id === busId);
  if (!bus) return null;
  const trip = state.trips.find((t) => t.bus_id === bus.id && t.status === 'running') || null;
  const loc = trip ? state.locations.find((l) => l.trip_id === trip.id) || null : null;
  const hw = getHardwareInfo(bus.id, now);
  const freshness = getLocationFreshness(loc, now);
  return { bus, trip, loc, hw, freshness };
}

function pickDefaultBusId() {
  if (selectedBusId && state.buses.some((b) => b.id === selectedBusId)) {
    return selectedBusId;
  }
  const withLocation = state.buses.find((b) => {
    const trip = state.trips.find((t) => t.bus_id === b.id && t.status === 'running');
    return trip && state.locations.some((l) => l.trip_id === trip.id);
  });
  if (withLocation) return withLocation.id;
  const withRunningTrip = state.buses.find((b) =>
    state.trips.some((t) => t.bus_id === b.id && t.status === 'running'),
  );
  if (withRunningTrip) return withRunningTrip.id;
  return state.buses[0]?.id || null;
}

function updateRealtimeBadge() {
  const pill = document.getElementById('realtime-pill');
  if (!pill) return;
  if (!BD.session) {
    pill.hidden = true;
    return;
  }
  pill.hidden = false;
  const labels = {
    connected: 'Live · Realtime',
    connecting: 'Connecting…',
    reconnecting: 'Reconnecting…',
    error: 'Polling fallback',
    disconnected: 'Sync paused',
  };
  pill.className = 'rt-pill rt-' + rtStatus;
  pill.textContent = labels[rtStatus] || 'Syncing…';
}

function upsertRow(list, row, key = 'id') {
  const idx = list.findIndex((item) => item[key] === row[key]);
  if (idx >= 0) {
    const next = list.slice();
    next[idx] = { ...next[idx], ...row };
    return next;
  }
  return [row, ...list];
}

function applyRealtimeChange(change) {
  const { table, type, record, old_record } = change;
  if (table === 'locations') {
    if (type === 'DELETE') {
      const tid = old_record?.trip_id || record?.trip_id;
      if (tid) state.locations = state.locations.filter((l) => l.trip_id !== tid);
    } else if (record?.trip_id) {
      state.locations = upsertRow(state.locations, record, 'trip_id');
    }
  } else if (table === 'trips') {
    if (type === 'DELETE') {
      const id = old_record?.id || record?.id;
      if (id) state.trips = state.trips.filter((t) => t.id !== id);
    } else if (record?.id) {
      if (record.status === 'completed') {
        state.trips = state.trips.filter((t) => t.id !== record.id);
        state.locations = state.locations.filter((l) => l.trip_id !== record.id);
      } else {
        state.trips = upsertRow(state.trips, record, 'id');
      }
    }
  } else if (table === 'gps_devices') {
    if (type === 'DELETE') {
      const id = old_record?.id || record?.id;
      if (id) state.devices = state.devices.filter((d) => d.id !== id);
    } else if (record?.id) {
      state.devices = upsertRow(state.devices, record, 'id');
      if (record.bus_id) {
        state.hardwareStatuses = upsertRow(
          state.hardwareStatuses,
          {
            bus_id: record.bus_id,
            device_status: record.status,
            last_seen_at: record.last_seen_at,
            last_fix_valid: record.last_fix_valid,
            last_satellites: record.last_satellites,
            firmware_version: record.firmware_version,
            updated_at: record.updated_at,
          },
          'bus_id',
        );
      }
    }
  } else if (table === 'bus_hardware_status') {
    if (type === 'DELETE') {
      const busId = old_record?.bus_id || record?.bus_id;
      if (busId) state.hardwareStatuses = state.hardwareStatuses.filter((h) => h.bus_id !== busId);
    } else if (record?.bus_id) {
      state.hardwareStatuses = upsertRow(state.hardwareStatuses, record, 'bus_id');
    }
  }
  syncLiveViews();
}

async function fetchLiveData() {
  const [buses, trips, locations, saved, devices, hardwareStatuses] = await Promise.all([
    BD.table('buses?order=created_at.desc'),
    BD.table('trips?status=eq.running'),
    BD.table('locations'),
    BD.table('favourites?user_id=eq.' + currentUser.id),
    BD.table('gps_devices?order=created_at.desc')
      .then((rows) => {
        hardwareSchemaReady = true;
        return rows;
      })
      .catch(() => {
        hardwareSchemaReady = false;
        return [];
      }),
    BD.table('bus_hardware_status').catch(() => []),
  ]);
  state.buses = buses || [];
  state.trips = trips || [];
  state.locations = locations || [];
  state.saved = saved || [];
  state.devices = devices || [];
  state.hardwareStatuses = hardwareStatuses || [];
  selectedBusId = pickDefaultBusId();
}

async function refreshLiveDataInPlace() {
  if (!BD.session || !currentUser) return;
  try {
    await fetchLiveData();
    syncLiveViews();
  } catch {
    // Keep existing data visible on transient network error
  }
}

function ensureRealtimeStarted() {
  if (rtSub || !BD.session) return;
  rtSub = BD.subscribeRealtime({
    tables: ['locations', 'trips', 'gps_devices', 'bus_hardware_status'],
    onChange: applyRealtimeChange,
    onStatus: (status) => {
      rtStatus = status;
      updateRealtimeBadge();
    },
  });

  clearInterval(fallbackPollTimer);
  fallbackPollTimer = setInterval(() => {
    if (document.visibilityState === 'visible') {
      refreshLiveDataInPlace();
    }
  }, 15000);

  clearInterval(relativeTickTimer);
  relativeTickTimer = setInterval(() => {
    updateLiveTimestampsOnly();
  }, 1000);
}

function stopRealtime() {
  if (rtSub) {
    rtSub.close();
    rtSub = null;
  }
  rtStatus = 'disconnected';
  clearInterval(fallbackPollTimer);
  fallbackPollTimer = null;
  clearInterval(relativeTickTimer);
  relativeTickTimer = null;
  destroyMap();
  updateRealtimeBadge();
}

function destroyMap() {
  if (leafletMap) {
    try { leafletMap.remove(); } catch {}
    leafletMap = null;
  }
  leafletMarkers.clear();
  leafletRouteLayer = null;
  leafletStopsLayer = null;
  mapCenteredOnce = false;
}

function createBusMarkerIcon(plate, isSelected, isStale, isHardware) {
  const cls = [
    'bd-bus-marker',
    isSelected ? 'is-selected' : '',
    isStale ? 'is-stale' : 'is-live',
    isHardware ? 'is-hardware' : 'is-browser',
  ]
    .filter(Boolean)
    .join(' ');
  return window.L.divIcon({
    className: cls,
    iconSize: [110, 36],
    iconAnchor: [55, 18],
    html: `<div class="bd-marker-pill"><span class="bd-marker-dot"></span><span>${esc(plate)}</span></div>`,
  });
}

function renderMapMarkersAndRoute() {
  const mapEl = document.getElementById('live-map');
  if (!mapEl) return;

  if (typeof window.L === 'undefined') {
    const bundle = selectedBusId ? getBusBundle(selectedBusId) : null;
    mapEl.innerHTML = `<div class="map-fallback"><strong>Map view unavailable offline</strong><p>${
      bundle?.loc
        ? `Live coordinates: ${bundle.loc.latitude.toFixed(6)}, ${bundle.loc.longitude.toFixed(6)}`
        : 'Waiting for an active running trip with GPS coordinates.'
    }</p>${
      bundle?.loc
        ? `<a class="button secondary" target="_blank" rel="noopener" href="https://www.openstreetmap.org/?mlat=${bundle.loc.latitude}&mlon=${bundle.loc.longitude}#map=16/${bundle.loc.latitude}/${bundle.loc.longitude}">Open in OpenStreetMap</a>`
        : ''
    }</div>`;
    return;
  }

  if (!leafletMap || leafletMap.getContainer() !== mapEl) {
    destroyMap();
    leafletMap = window.L.map(mapEl, { zoomControl: true }).setView([28.6139, 77.209], 12);
    window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(leafletMap);
    leafletRouteLayer = window.L.layerGroup().addTo(leafletMap);
    leafletStopsLayer = window.L.layerGroup().addTo(leafletMap);
  }

  const now = Date.now();
  const activeBusIds = new Set();

  state.buses.forEach((bus) => {
    const bundle = getBusBundle(bus.id, now);
    if (!bundle?.loc) return;
    activeBusIds.add(bus.id);

    const { loc, freshness } = bundle;
    const isSelected = bus.id === selectedBusId;
    const isStale = freshness.state === 'stale';
    const isHardware = loc.source === 'hardware';
    const latLng = [loc.latitude, loc.longitude];
    const icon = createBusMarkerIcon(bus.plate, isSelected, isStale, isHardware);

    const popupHtml = `<strong>${esc(bus.plate)}</strong><br>${esc(bus.route)}<br>Source: ${
      isHardware ? 'Hardware GPS' : 'Browser GPS'
    }<br>Lat/Lng: ${loc.latitude.toFixed(6)}, ${loc.longitude.toFixed(6)}${
      loc.speed_kmph != null ? `<br>Speed: ${Number(loc.speed_kmph).toFixed(1)} km/h` : ''
    }${loc.satellites != null ? `<br>Satellites: ${loc.satellites}` : ''}`;

    let marker = leafletMarkers.get(bus.id);
    if (!marker) {
      marker = window.L.marker(latLng, { icon }).addTo(leafletMap);
      marker.on('click', () => {
        selectedBusId = bus.id;
        syncLiveViews(true);
      });
      leafletMarkers.set(bus.id, marker);
    } else {
      marker.setLatLng(latLng);
      marker.setIcon(icon);
    }
    marker.setZIndexOffset(isSelected ? 1000 : 100);
    marker.bindPopup(popupHtml);
  });

  // Remove markers for trips that completed
  for (const [busId, marker] of leafletMarkers.entries()) {
    if (!activeBusIds.has(busId)) {
      leafletMap.removeLayer(marker);
      leafletMarkers.delete(busId);
    }
  }

  // Draw selected bus route geometry & stops
  leafletRouteLayer.clearLayers();
  leafletStopsLayer.clearLayers();
  const selectedBundle = selectedBusId ? getBusBundle(selectedBusId, now) : null;
  const bus = selectedBundle?.bus;
  if (bus) {
    if (Array.isArray(bus.route_shape) && bus.route_shape.length >= 2) {
      window.L.polyline(bus.route_shape, {
        color: '#b62940',
        weight: 4,
        opacity: 0.8,
      }).addTo(leafletRouteLayer);
    }
    if (Array.isArray(bus.route_stops)) {
      bus.route_stops.forEach((stop) => {
        if (typeof stop?.lat === 'number' && typeof stop?.lng === 'number') {
          window.L.circleMarker([stop.lat, stop.lng], {
            radius: 6,
            color: '#fff',
            weight: 2,
            fillColor: '#25242b',
            fillOpacity: 1,
          })
            .bindTooltip(esc(stop.name), { direction: 'top' })
            .addTo(leafletStopsLayer);
        }
      });
    }
  }

  if (selectedBundle?.loc && (followSelected || !mapCenteredOnce)) {
    const target = [selectedBundle.loc.latitude, selectedBundle.loc.longitude];
    if (!mapCenteredOnce) {
      leafletMap.setView(target, 15);
      mapCenteredOnce = true;
    } else {
      leafletMap.panTo(target, { animate: true, duration: 0.7 });
    }
  } else if (!mapCenteredOnce && activeBusIds.size > 0) {
    const first = [...leafletMarkers.values()][0].getLatLng();
    leafletMap.setView(first, 13);
    mapCenteredOnce = true;
  }
}

function computeMathEta(bus, trip, loc) {
  if (!trip || !loc || loc.latitude == null || loc.longitude == null || !trip.next_stop) {
    return null;
  }
  const stops = Array.isArray(bus?.route_stops) ? bus.route_stops : [];
  const targetName = String(trip.next_stop).toLowerCase().trim();
  const stop = stops.find(
    (s) =>
      s &&
      typeof s.lat === 'number' &&
      typeof s.lng === 'number' &&
      String(s.name || '').toLowerCase().trim() === targetName,
  );
  if (!stop) return null;

  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(stop.lat - loc.latitude);
  const dLon = toRad(stop.lng - loc.longitude);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(loc.latitude)) * Math.cos(toRad(stop.lat)) * Math.sin(dLon / 2) ** 2;
  const remainingKm = 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
  const rawSpeed = loc.speed_kmph ?? loc.speed_kmh;
  const usingFallbackSpeed = !(typeof rawSpeed === 'number' && rawSpeed >= 5);
  const speedKmh = usingFallbackSpeed ? 25 : Math.min(120, rawSpeed);
  const delayMin = Math.max(0, Number(trip.delay_minutes) || 0);
  const etaMinutes = Math.round(((remainingKm / speedKmh) * 60 + delayMin) * 10) / 10;
  return {
    stopName: stop.name,
    remainingKm: Math.round(remainingKm * 100) / 100,
    speedKmh: Math.round(speedKmh * 10) / 10,
    delayMin,
    etaMinutes,
    usingFallbackSpeed,
  };
}

function renderTelemetryPanel() {
  const el = document.getElementById('live-telemetry');
  if (!el) return;
  const now = Date.now();
  const bundle = selectedBusId ? getBusBundle(selectedBusId, now) : null;

  if (!bundle) {
    el.innerHTML = `<div class="telemetry-empty"><h3>No bus selected</h3><p>Registered buses and running trips will appear here once added by a fleet owner.</p></div>`;
    return;
  }

  const { bus, trip, loc, hw, freshness } = bundle;
  const hasLoc = Boolean(loc);
  const sourceLabel = !loc
    ? 'No GPS feed'
    : loc.source === 'hardware'
      ? 'Physical Hardware GPS'
      : 'Driver Browser GPS';

  const staleWarning =
    trip && hasLoc && freshness.state === 'stale'
      ? `<div class="telemetry-alert is-stale" role="alert">Stale GPS signal — last update was ${esc(formatAge(freshness.ageMs))}. Position may no longer be current.</div>`
      : trip && hasLoc && freshness.state === 'delayed'
        ? `<div class="telemetry-alert is-delayed" role="status">Delayed GPS signal — last update was ${esc(formatAge(freshness.ageMs))}.</div>`
        : trip && !hasLoc
          ? `<div class="telemetry-alert is-waiting" role="status">Trip is running — waiting for first valid GPS fix from ${hw.assigned ? 'hardware tracker' : 'driver device'}.</div>`
          : !trip
            ? `<div class="telemetry-alert is-idle">No running trip on this bus right now. Live coordinates appear only while a trip is running.</div>`
            : '';

  el.innerHTML = `
    <div class="telemetry-head">
      <div>
        <span class="tag">${esc(bus.status)}</span>
        <h3>${esc(bus.plate)}</h3>
        <p>${esc(bus.route)}</p>
      </div>
      <div class="telemetry-badges">
        <span class="status-pill hw-${esc(hw.state)}">${esc(hw.label)}</span>
        <span class="status-pill trip-${trip ? 'running' : 'idle'}">${trip ? 'Trip running' : 'Idle'}</span>
      </div>
    </div>
    ${staleWarning}
    <div class="telemetry-grid">
      <div class="telemetry-stat">
        <span>Coordinates (Lat, Lng)</span>
        <strong>${hasLoc ? `${loc.latitude.toFixed(6)}, ${loc.longitude.toFixed(6)}` : '—'}</strong>
      </div>
      <div class="telemetry-stat">
        <span>Speed</span>
        <strong>${hasLoc && loc.speed_kmph != null ? `${Number(loc.speed_kmph).toFixed(1)} km/h` : '—'}</strong>
      </div>
      <div class="telemetry-stat">
        <span>Satellites &amp; Accuracy</span>
        <strong>${
          hasLoc
            ? `${loc.satellites != null ? `${loc.satellites} sats` : '—'} · ${
                loc.accuracy != null ? `±${Math.round(loc.accuracy)} m` : '—'
              }`
            : hw.satellites != null
              ? `${hw.satellites} sats`
              : '—'
        }</strong>
      </div>
      <div class="telemetry-stat">
        <span>Last GPS update</span>
        <strong data-live-age="${hasLoc ? esc(loc.updated_at) : hw.lastSeenAt ? esc(hw.lastSeenAt) : ''}">${
          hasLoc
            ? `${esc(new Date(loc.updated_at).toLocaleTimeString())} (${esc(formatAge(freshness.ageMs))})`
            : hw.lastSeenAt
              ? `Seen ${esc(formatAge(hw.ageMs))}`
              : 'Never'
        }</strong>
      </div>
      <div class="telemetry-stat">
        <span>GPS Source</span>
        <strong>${esc(sourceLabel)}</strong>
      </div>
      <div class="telemetry-stat">
        <span>Trip Status</span>
        <strong>${trip?.next_stop ? `Next: ${esc(trip.next_stop)}` : trip ? 'Active trip' : 'Not started'}</strong>
      </div>
      <div class="telemetry-stat">
        <span>Estimated Arrival (ETA)</span>
        <strong>${(() => {
          const eta = computeMathEta(bus, trip, loc);
          if (eta) {
            return `~${eta.etaMinutes} min (${eta.remainingKm.toFixed(1)} km · est.)`;
          }
          if (trip?.next_arrival_at) {
            const mins = Math.max(0, Math.round((Date.parse(trip.next_arrival_at) - now) / 60000));
            return `~${mins} min (reported)`;
          }
          return 'Unavailable';
        })()}</strong>
      </div>
    </div>
    ${
      hasLoc
        ? `<div class="telemetry-links">
            <a class="button secondary" target="_blank" rel="noopener" href="https://www.openstreetmap.org/?mlat=${loc.latitude}&mlon=${loc.longitude}#map=16/${loc.latitude}/${loc.longitude}">Open in OpenStreetMap</a>
            <button type="button" class="secondary" id="center-selected-bus">Center map</button>
          </div>`
        : ''
    }
  `;

  document.getElementById('center-selected-bus')?.addEventListener('click', () => {
    if (leafletMap && loc) {
      leafletMap.setView([loc.latitude, loc.longitude], 16, { animate: true });
    }
  });
}

function updateLiveTimestampsOnly() {
  const now = Date.now();
  document.querySelectorAll('[data-live-age]').forEach((el) => {
    const iso = el.dataset.liveAge;
    if (!iso) return;
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return;
    const ageMs = Math.max(0, now - ms);
    el.textContent = `${new Date(ms).toLocaleTimeString()} (${formatAge(ageMs)})`;
  });
}

function drawBusCards() {
  const list = document.getElementById('bus-cards-grid');
  if (!list) return;
  const uid = currentUser.id;
  const now = Date.now();
  let visibleBuses = state.buses;
  if (activeTab === 'fleet' && role === 'owner') {
    visibleBuses = visibleBuses.filter((b) => b.owner_id === uid);
  } else if (activeTab === 'drive' && role === 'driver') {
    visibleBuses = visibleBuses.filter((b) => b.driver_id === uid);
  } else if (activeTab === 'saved') {
    visibleBuses = visibleBuses.filter((b) => state.saved.some((s) => s.bus_id === b.id));
  }

  const term = searchTerm.trim().toLowerCase();
  const filtered = visibleBuses.filter((b) =>
    (b.plate + ' ' + b.route).toLowerCase().includes(term),
  );

  list.innerHTML =
    filtered
      .map((b) => {
        const bundle = getBusBundle(b.id, now);
        const { trip, loc, hw, freshness } = bundle;
        const isSelected = b.id === selectedBusId;
        const isSaved = state.saved.some((s) => s.bus_id === b.id);
        return `<article class="card ${isSelected ? 'card-selected' : ''}" data-bus-card="${esc(b.id)}">
          <div class="card-head-row">
            <span class="tag">${esc(b.status)}</span>
            <span class="status-pill hw-${esc(hw.state)}">${esc(hw.label)}</span>
          </div>
          <h2>${esc(b.plate)}</h2>
          <p>${esc(b.route)}</p>
          <p>${b.capacity} seats${trip ? ' · <b>Trip in progress</b>' : ''}</p>
          ${
            loc
              ? `<p class="coord-line">${loc.latitude.toFixed(5)}, ${loc.longitude.toFixed(5)} · ${
                  loc.source === 'hardware' ? 'Hardware' : 'Browser'
                }${loc.speed_kmph != null ? ` · ${Number(loc.speed_kmph).toFixed(1)} km/h` : ''}${
                  loc.satellites != null ? ` · ${loc.satellites} sats` : ''
                }</p>
                <p class="freshness-line freshness-${esc(freshness.state)}">Updated <span data-live-age="${esc(loc.updated_at)}">${esc(new Date(loc.updated_at).toLocaleTimeString())} (${esc(formatAge(freshness.ageMs))})</span></p>`
              : `<p><small>${
                  trip
                    ? 'Running trip awaiting GPS fix.'
                    : hw.assigned && hw.lastSeenAt
                      ? `Hardware ${hw.state} · last seen ${formatAge(hw.ageMs)}`
                      : 'No active GPS location available.'
                }</small></p>`
          }
          <div class="actions">
            ${
              activeTab === 'buses' || activeTab === 'saved'
                ? `<button type="button" data-select-bus="${esc(b.id)}" class="${isSelected ? '' : 'secondary'}">${
                    isSelected ? 'Selected on map' : 'Track on map'
                  }</button>`
                : ''
            }
            <button type="button" data-save="${esc(b.id)}" class="secondary">${
              isSaved ? 'Remove saved' : 'Save bus'
            }</button>
            ${
              loc
                ? `<a class="button secondary" target="_blank" rel="noopener" href="https://www.openstreetmap.org/?mlat=${loc.latitude}&mlon=${loc.longitude}#map=16/${loc.latitude}/${loc.longitude}">OSM</a>`
                : ''
            }
            ${
              activeTab === 'fleet'
                ? `<button type="button" data-maintain="${esc(b.id)}" data-status="${
                    b.status === 'active' ? 'maintenance' : 'active'
                  }">${b.status === 'active' ? 'Mark maintenance' : 'Activate'}</button>
                   <form data-assign="${esc(b.id)}" class="inline-assign-form">
                     <label for="assign-driver-${esc(b.id)}">Approved driver account ID</label>
                     <input id="assign-driver-${esc(b.id)}" name="driver" placeholder="UUID from driver profile" value="${esc(b.driver_id)}">
                     <button>Assign driver</button>
                   </form>`
                : ''
            }
            ${
              activeTab === 'drive'
                ? trip
                  ? `<button type="button" data-gps="${esc(trip.id)}">Share browser GPS</button>
                     <button type="button" data-stop-gps class="secondary">Stop sharing</button>
                     <button type="button" data-finish="${esc(trip.id)}">Finish trip</button>`
                  : b.status === 'active'
                    ? `<button type="button" data-start="${esc(b.id)}">Start trip</button>`
                    : ''
                : ''
            }
          </div>
        </article>`;
      })
      .join('') ||
    '<div class="empty"><h3>No buses available yet</h3><p>Approved owners can add their fleet. Actual buses will appear here once registered.</p></div>';

  bindBusCardActions(list);
}

function bindBusCardActions(list) {
  const uid = currentUser.id;
  list.querySelectorAll('[data-select-bus]').forEach((b) => {
    b.onclick = () => {
      selectedBusId = b.dataset.selectBus;
      mapCenteredOnce = false;
      if (activeTab !== 'buses') {
        activeTab = 'buses';
        dashboard();
        return;
      }
      syncLiveViews(true);
      document.getElementById('live-map-panel')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    };
  });
  list.querySelectorAll('[data-save]').forEach((b) => {
    b.onclick = () =>
      action(() =>
        state.saved.some((s) => s.bus_id === b.dataset.save)
          ? BD.remove('favourites?user_id=eq.' + uid + '&bus_id=eq.' + b.dataset.save)
          : BD.insert('favourites', { user_id: uid, bus_id: b.dataset.save }),
      );
  });
  list.querySelectorAll('[data-maintain]').forEach((b) => {
    b.onclick = () => action(() => BD.patch('buses?id=eq.' + b.dataset.maintain, { status: b.dataset.status }));
  });
  list.querySelectorAll('[data-assign]').forEach((f) => {
    f.onsubmit = (e) => {
      e.preventDefault();
      const id = f.driver.value.trim();
      if (id && !/^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(id)) {
        return notify('Enter a valid driver account UUID.');
      }
      action(() => BD.patch('buses?id=eq.' + f.dataset.assign, { driver_id: id || null }));
    };
  });
  list.querySelectorAll('[data-start]').forEach((b) => {
    b.onclick = () => action(() => BD.insert('trips', { bus_id: b.dataset.start, driver_id: uid }));
  });
  list.querySelectorAll('[data-finish]').forEach((b) => {
    b.onclick = () =>
      action(async () => {
        stopGPS();
        await BD.patch('trips?id=eq.' + b.dataset.finish, { status: 'completed' });
      });
  });
  list.querySelectorAll('[data-stop-gps]').forEach((b) => {
    b.onclick = () => {
      stopGPS();
      notify('Browser location sharing stopped.');
    };
  });
  list.querySelectorAll('[data-gps]').forEach((b) => {
    b.onclick = () => {
      if (!navigator.geolocation) return notify('Location is not supported on this device.');
      stopGPS();
      let last = 0;
      watch = navigator.geolocation.watchPosition(
        async (pos) => {
          if (Date.now() - last < 10000) return;
          last = Date.now();
          try {
            await BD.upsert('locations', {
              trip_id: b.dataset.gps,
              latitude: pos.coords.latitude,
              longitude: pos.coords.longitude,
              accuracy: pos.coords.accuracy,
              source: 'browser',
              updated_at: new Date().toISOString(),
            });
            notify('Browser GPS location shared');
          } catch (e) {
            stopGPS();
            notify(e.message);
          }
        },
        (e) => notify(e.message),
        { enableHighAccuracy: true, maximumAge: 10000, timeout: 15000 },
      );
      notify('Waiting for device location permission…');
    };
  });
}

function renderBusSelector() {
  const select = document.getElementById('live-bus-select');
  if (!select) return;
  select.innerHTML = state.buses.length
    ? state.buses
        .map((b) => {
          const trip = state.trips.find((t) => t.bus_id === b.id && t.status === 'running');
          return `<option value="${esc(b.id)}" ${b.id === selectedBusId ? 'selected' : ''}>${esc(b.plate)} · ${esc(b.route)}${trip ? ' (Running)' : ''}</option>`;
        })
        .join('')
    : '<option value="">No registered buses</option>';
}

function renderDeviceManager(container) {
  if (!container) return;
  if (!hardwareSchemaReady) {
    container.innerHTML = `<div class="card"><h2>GPS Hardware Trackers</h2><p class="notice">The <code>gps_devices</code> migration has not been applied to this Supabase project yet. Apply <code>database/migrations/20261127010000_gps_hardware_tracking.sql</code> to enable hardware device registration.</p></div>`;
    return;
  }

  const uid = currentUser.id;
  const manageableBuses =
    role === 'admin' ? state.buses : state.buses.filter((b) => b.owner_id === uid);
  const visibleDevices =
    role === 'admin' ? state.devices : state.devices.filter((d) => d.owner_id === uid);
  const now = Date.now();

  const tokenBanner = revealedToken
    ? `<div class="token-reveal card" role="alert">
        <h3>Save your private device token now</h3>
        <p>Device <strong>${esc(revealedToken.device_uid)}</strong> token (shown once — copy into <code>secrets.h</code> on your NodeMCU ESP8266):</p>
        <div class="token-box">
          <code id="revealed-token-value">${esc(revealedToken.device_token)}</code>
          <button type="button" id="copy-device-token">Copy token</button>
          <button type="button" id="dismiss-device-token" class="secondary">Dismiss</button>
        </div>
      </div>`
    : '';

  container.innerHTML = `
    ${tokenBanner}
    <div class="card">
      <h2>Register physical GPS device</h2>
      <p>Provision a private per-device authentication token for your NodeMCU ESP8266 + NEO-6M GPS unit.</p>
      <form id="register-device-form" class="device-form-grid">
        <div>
          <label for="dev-uid">Device UID</label>
          <input id="dev-uid" name="device_uid" minlength="3" maxlength="64" pattern="[A-Za-z0-9_-]+" placeholder="BD-ESP8266-01" required>
        </div>
        <div>
          <label for="dev-label">Label</label>
          <input id="dev-label" name="label" maxlength="100" placeholder="Route 522 Bus Tracker">
        </div>
        <div>
          <label for="dev-bus">Assign to bus (optional)</label>
          <select id="dev-bus" name="bus_id">
            <option value="">Unassigned</option>
            ${manageableBuses.map((b) => `<option value="${esc(b.id)}">${esc(b.plate)} · ${esc(b.route)}</option>`).join('')}
          </select>
        </div>
        <div>
          <label for="dev-model">Hardware model</label>
          <input id="dev-model" name="hardware_model" maxlength="60" value="ESP8266-NEO6M">
        </div>
        <button type="submit">Register &amp; generate token</button>
      </form>
    </div>
    <div class="card">
      <h2>Registered GPS hardware (${visibleDevices.length})</h2>
      ${
        visibleDevices.length
          ? `<div class="device-list">${visibleDevices
              .map((d) => {
                const seenMs = d.last_seen_at ? Date.parse(d.last_seen_at) : NaN;
                const ageMs = Number.isFinite(seenMs) ? Math.max(0, now - seenMs) : Infinity;
                const hwState =
                  d.status === 'disabled'
                    ? 'disabled'
                    : ageMs <= HARDWARE_ONLINE_MS
                      ? 'online'
                      : ageMs <= LOCATION_STALE_MS
                        ? 'delayed'
                        : 'offline';
                const assignedBus = state.buses.find((b) => b.id === d.bus_id);
                return `<article class="device-row" data-device-id="${esc(d.id)}">
                  <div class="device-row-main">
                    <div class="card-head-row">
                      <strong>${esc(d.device_uid)}</strong>
                      <span class="status-pill hw-${hwState}">${hwState}</span>
                      ${d.label ? `<span class="tag">${esc(d.label)}</span>` : ''}
                    </div>
                    <p><small>Model: ${esc(d.hardware_model)} · Token: <code>${esc(d.token_hint || 'configured')}</code>${
                      d.firmware_version ? ` · FW ${esc(d.firmware_version)}` : ''
                    }</small></p>
                    <p><small>Last seen: ${
                      d.last_seen_at ? `${esc(new Date(d.last_seen_at).toLocaleTimeString())} (${esc(formatAge(ageMs))})` : 'Never'
                    } · Fix: ${d.last_fix_valid ? 'Valid' : 'Waiting'}${
                      d.last_satellites != null ? ` · ${d.last_satellites} sats` : ''
                    }${d.last_speed_kmph != null ? ` · ${Number(d.last_speed_kmph).toFixed(1)} km/h` : ''}</small></p>
                  </div>
                  <div class="device-row-controls">
                    <label for="device-bus-${esc(d.id)}">Assigned bus (${assignedBus ? esc(assignedBus.plate) : 'None'})</label>
                    <div class="actions">
                      <select id="device-bus-${esc(d.id)}" data-device-bus="${esc(d.id)}" aria-label="Assign bus for ${esc(d.device_uid)}">
                        <option value="">Unassigned</option>
                        ${manageableBuses
                          .map(
                            (b) =>
                              `<option value="${esc(b.id)}" ${d.bus_id === b.id ? 'selected' : ''}>${esc(b.plate)} · ${esc(b.route)}</option>`,
                          )
                          .join('')}
                      </select>
                      <button type="button" data-save-device-bus="${esc(d.id)}">Save bus</button>
                      <button type="button" class="secondary" data-toggle-device="${esc(d.id)}" data-next-status="${
                        d.status === 'active' ? 'disabled' : 'active'
                      }">${d.status === 'active' ? 'Disable' : 'Enable'}</button>
                      <button type="button" class="secondary" data-rotate-token="${esc(d.id)}">Rotate token</button>
                      <button type="button" class="secondary" data-delete-device="${esc(d.id)}">Delete</button>
                    </div>
                  </div>
                </article>`;
              })
              .join('')}</div>`
          : '<div class="empty"><p>No physical GPS devices registered yet.</p></div>'
      }
    </div>
  `;

  document.getElementById('copy-device-token')?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(revealedToken.device_token);
      notify('Device token copied to clipboard');
    } catch {
      notify('Select and copy the token manually.');
    }
  });
  document.getElementById('dismiss-device-token')?.addEventListener('click', () => {
    revealedToken = null;
    renderDeviceManager(container);
  });

  const regForm = document.getElementById('register-device-form');
  if (regForm) {
    regForm.onsubmit = async (e) => {
      e.preventDefault();
      const btn = regForm.querySelector('button[type="submit"]');
      btn.disabled = true;
      try {
        const fd = new FormData(regForm);
        const res = await BD.rpc('register_gps_device', {
          p_device_uid: String(fd.get('device_uid') || '').trim(),
          p_label: String(fd.get('label') || '').trim(),
          p_bus_id: fd.get('bus_id') ? String(fd.get('bus_id')) : null,
          p_hardware_model: String(fd.get('hardware_model') || 'ESP8266-NEO6M').trim(),
        });
        revealedToken = {
          device_uid: res?.device?.device_uid || String(fd.get('device_uid') || ''),
          device_token: res?.device_token || '',
        };
        notify('GPS device registered. Copy the private token now.');
        await fetchLiveData();
        renderDeviceManager(container);
      } catch (err) {
        notify(err.message);
      } finally {
        btn.disabled = false;
      }
    };
  }

  container.querySelectorAll('[data-save-device-bus]').forEach((btn) => {
    btn.onclick = () => {
      const id = btn.dataset.saveDeviceBus;
      const select = container.querySelector(`[data-device-bus="${id}"]`);
      const busId = select?.value || null;
      action(() => BD.patch('gps_devices?id=eq.' + id, { bus_id: busId }));
    };
  });
  container.querySelectorAll('[data-toggle-device]').forEach((btn) => {
    btn.onclick = () =>
      action(() => BD.patch('gps_devices?id=eq.' + btn.dataset.toggleDevice, { status: btn.dataset.nextStatus }));
  });
  container.querySelectorAll('[data-rotate-token]').forEach((btn) => {
    btn.onclick = async () => {
      btn.disabled = true;
      try {
        const res = await BD.rpc('rotate_gps_device_token', { p_device_id: btn.dataset.rotateToken });
        revealedToken = {
          device_uid: res?.device_uid || 'device',
          device_token: res?.device_token || '',
        };
        notify('New private device token issued.');
        await fetchLiveData();
        renderDeviceManager(container);
      } catch (err) {
        notify(err.message);
      } finally {
        btn.disabled = false;
      }
    };
  });
  container.querySelectorAll('[data-delete-device]').forEach((btn) => {
    btn.onclick = () => {
      action(() => BD.remove('gps_devices?id=eq.' + btn.dataset.deleteDevice));
    };
  });
}

function syncLiveViews(forceCenter = false) {
  if (forceCenter) mapCenteredOnce = false;
  renderBusSelector();
  renderMapMarkersAndRoute();
  renderTelemetryPanel();
  drawBusCards();
  const devMount = document.getElementById('device-manager-mount');
  if (devMount) renderDeviceManager(devMount);
}

async function loadIdentity() {
  currentUser = await BD.request('/auth/v1/user');
  const grants = await BD.table('role_grants?user_id=eq.' + currentUser.id);
  role = currentUser.app_metadata?.role === 'admin' ? 'admin' : grants[0]?.role || 'user';
  const wanted = sessionStorage.getItem('bd-requested-role');
  if (['driver', 'owner'].includes(wanted) && role === 'user') {
    const r = await BD.table('role_requests?user_id=eq.' + currentUser.id);
    if (!r.length) await BD.insert('role_requests', { user_id: currentUser.id, requested_role: wanted });
  }
  sessionStorage.removeItem('bd-requested-role');
}

async function dashboard() {
  const root = document.getElementById('workspace');
  if (!root) return;
  root.innerHTML = '<p>Loading your workspace…</p>';
  destroyMap();

  try {
    await loadIdentity();
    document.getElementById('logout').hidden = false;
    ensureRealtimeStarted();
    updateRealtimeBadge();

    const requests = await BD.table('role_requests?user_id=eq.' + currentUser.id);
    const tabs = [
      'buses',
      'saved',
      'profile',
      'support',
      ...(role === 'owner' ? ['fleet'] : []),
      ...(role === 'driver' ? ['drive'] : []),
      ...(role === 'admin' ? ['approvals', 'devices'] : []),
    ];
    if (!tabs.includes(activeTab)) activeTab = 'buses';
    if (activeTab !== 'fleet' && activeTab !== 'devices') revealedToken = null;

    const tabLabels = {
      buses: 'Find buses',
      saved: 'Saved buses',
      profile: 'My profile',
      support: 'Help & support',
      fleet: 'My fleet',
      drive: 'Driver console',
      approvals: 'Admin approvals',
      devices: 'GPS hardware',
    };

    root.innerHTML = `<span class="eyebrow">BUSDEKHO · ${esc(role.toUpperCase())}</span><h1>Your journey, connected.</h1><p>Real-time fleet tracking, trip status, and account tools in one place.</p>${requests[0] && role === 'user' ? `<p class="notice">${esc(requests[0].requested_role)} access request: ${esc(requests[0].status)}. Passenger features remain available.</p>` : ''}<nav>${tabs.map((x) => `<button data-tab="${x}" class="${activeTab === x ? '' : 'secondary'}">${tabLabels[x]}</button>`).join('')}</nav><section id="panel"></section>`;

    root.querySelectorAll('[data-tab]').forEach((b) => {
      b.onclick = () => {
        activeTab = b.dataset.tab;
        dashboard();
      };
    });
    await panel();
  } catch (e) {
    root.innerHTML = `<div class="card"><h2>Unable to load your account</h2><p>${esc(e.message)}</p><button onclick="location.reload()">Retry</button><button id="reset-login" class="secondary">Sign in again</button></div>`;
    root.querySelector('#reset-login').onclick = async () => {
      stopRealtime();
      await BD.logout().catch(() => {});
      location.reload();
    };
  }
}

function formHandler(id, fn) {
  const f = document.getElementById(id);
  if (f) {
    f.onsubmit = async (e) => {
      e.preventDefault();
      const b = f.querySelector('button');
      b.disabled = true;
      try {
        await fn(new FormData(f));
        notify('Saved successfully');
        await dashboard();
      } catch (err) {
        notify(err.message);
      } finally {
        b.disabled = false;
      }
    };
  }
}

async function panel() {
  const p = document.getElementById('panel');
  const uid = currentUser.id;

  if (activeTab === 'profile') {
    const rows = await BD.table('profiles?user_id=eq.' + uid);
    const v = rows[0] || {};
    p.innerHTML = `<div class="card"><h2>Personal details</h2><p><small>Your account ID: ${esc(uid)}</small></p><form id="profile-form"><label for="prof-name">Name</label><input id="prof-name" name="name" maxlength="100" value="${esc(v.name)}" required><label for="prof-home">Home stop</label><input id="prof-home" name="home_stop" value="${esc(v.home_stop)}"><label for="prof-work">Work / college stop</label><input id="prof-work" name="work_stop" value="${esc(v.work_stop)}"><button>Save profile</button></form></div>`;
    formHandler('profile-form', (d) => BD.upsert('profiles', { user_id: uid, ...Object.fromEntries(d) }));
    return;
  }

  if (activeTab === 'support') {
    const rows = await BD.table('support_tickets?order=created_at.desc');
    p.innerHTML =
      `<div class="card"><h2>How can we help?</h2><form id="support-form"><label for="sup-subject">Subject</label><input id="sup-subject" name="subject" minlength="3" maxlength="160" required><label for="sup-message">Describe the issue</label><textarea id="sup-message" name="message" minlength="5" maxlength="3000" required></textarea><button>Send request</button></form></div>` +
      rows
        .map(
          (r) =>
            `<div class="card"><b>${esc(r.subject)}</b><p>${esc(r.message)}</p><span class="tag">${esc(r.status)}</span>${role === 'admin' && r.status === 'open' ? `<button data-resolve="${r.id}">Resolve</button>` : ''}</div>`,
        )
        .join('');
    formHandler('support-form', (d) => BD.insert('support_tickets', { user_id: uid, ...Object.fromEntries(d) }));
    p.querySelectorAll('[data-resolve]').forEach((b) => {
      b.onclick = () => action(() => BD.patch('support_tickets?id=eq.' + b.dataset.resolve, { status: 'resolved' }));
    });
    return;
  }

  if (activeTab === 'approvals' && role === 'admin') {
    const rows = await BD.table('role_requests?status=eq.pending');
    p.innerHTML =
      '<h2>Access requests</h2>' +
      rows
        .map(
          (r) =>
            `<div class="card"><b>${esc(r.requested_role)}</b><p>Account: ${esc(r.user_id)}</p><button data-approve="${r.user_id}" data-role="${r.requested_role}">Approve</button> <button class="secondary" data-reject="${r.user_id}">Reject</button></div>`,
        )
        .join('') +
      (!rows.length ? '<div class="empty">No pending requests.</div>' : '');
    p.querySelectorAll('[data-approve]').forEach((b) => {
      b.onclick = () =>
        action(async () => {
          await BD.upsert('role_grants', { user_id: b.dataset.approve, role: b.dataset.role });
          await BD.patch('role_requests?user_id=eq.' + b.dataset.approve, { status: 'approved' });
        });
    });
    p.querySelectorAll('[data-reject]').forEach((b) => {
      b.onclick = () => action(() => BD.patch('role_requests?user_id=eq.' + b.dataset.reject, { status: 'rejected' }));
    });
    return;
  }

  await fetchLiveData();

  if (activeTab === 'devices' && role === 'admin') {
    p.innerHTML = '<div id="device-manager-mount"></div>';
    renderDeviceManager(document.getElementById('device-manager-mount'));
    return;
  }

  if (activeTab === 'fleet' && role === 'owner') {
    p.innerHTML = `
      <div class="card">
        <h2>Add a bus</h2>
        <form id="bus-form" class="fleet-form-grid">
          <div><label for="bus-plate">Registration number</label><input id="bus-plate" name="plate" minlength="3" maxlength="20" required></div>
          <div><label for="bus-route">Route (start – destination)</label><input id="bus-route" name="route" minlength="3" maxlength="200" required></div>
          <div><label for="bus-capacity">Seats</label><input id="bus-capacity" name="capacity" type="number" min="1" max="100" required></div>
          <button>Add bus</button>
        </form>
      </div>
      <div id="device-manager-mount"></div>
      <h2>Your fleet</h2>
      <div id="bus-cards-grid" class="grid"></div>
    `;
    formHandler('bus-form', (d) =>
      BD.insert('buses', {
        owner_id: uid,
        plate: d.get('plate').trim().toUpperCase(),
        route: d.get('route'),
        capacity: Number(d.get('capacity')),
      }),
    );
    renderDeviceManager(document.getElementById('device-manager-mount'));
    drawBusCards();
    return;
  }

  if (activeTab === 'drive' && role === 'driver') {
    p.innerHTML = `
      <div class="card">
        <h2>Driver trip &amp; GPS console</h2>
        <p>Start a trip to stream live coordinates from your bus's assigned physical ESP8266 GPS hardware (or share browser GPS as a fallback). Finish the trip when the journey ends.</p>
      </div>
      <div id="bus-cards-grid" class="grid"></div>
      <div class="toolbar-row"><button type="button" id="manual-refresh" class="secondary">Sync status now</button></div>
    `;
    drawBusCards();
    document.getElementById('manual-refresh').onclick = () => action(() => fetchLiveData());
    return;
  }

  if (activeTab === 'saved') {
    const savedBuses = state.buses.filter((b) => state.saved.some((s) => s.bus_id === b.id));
    p.innerHTML = `
      <div class="fleet-list-header">
        <div>
          <h2>Your saved buses (${savedBuses.length})</h2>
          <p><small>Quick access to buses you saved from Find buses.</small></p>
        </div>
        <div class="search-wrap">
          <label for="route-search">Search saved buses</label>
          <input id="route-search" type="search" value="${esc(searchTerm)}" placeholder="Search plate or destination">
        </div>
      </div>
      <div id="bus-cards-grid" class="grid"></div>
      <div class="toolbar-row"><button type="button" id="manual-refresh" class="secondary">Sync now</button></div>
    `;
    document.getElementById('route-search').oninput = (e) => {
      searchTerm = e.target.value;
      drawBusCards();
    };
    document.getElementById('manual-refresh').onclick = async () => {
      await refreshLiveDataInPlace();
      notify('Saved buses synchronized');
    };
    drawBusCards();
    return;
  }

  // Passenger / Find buses live map tracking view
  p.innerHTML = `
    <section id="live-map-panel" class="live-map-card" aria-label="Live hardware GPS map">
      <div class="live-map-toolbar">
        <div class="live-select-group">
          <label for="live-bus-select">Selected bus</label>
          <select id="live-bus-select"></select>
        </div>
        <div class="live-map-controls">
          <label class="follow-toggle"><input type="checkbox" id="follow-bus-toggle" ${followSelected ? 'checked' : ''}>Auto-follow bus</label>
          <button type="button" id="manual-refresh" class="secondary">Sync now</button>
        </div>
      </div>
      <div class="live-map-layout">
        <div id="live-map" class="live-map-canvas" role="region" aria-label="OpenStreetMap live bus location"></div>
        <aside id="live-telemetry" class="live-telemetry-panel" aria-live="polite"></aside>
      </div>
    </section>
    <div class="fleet-list-header">
      <div>
        <h2>${activeTab === 'saved' ? 'Your saved buses' : 'Find your next bus'}</h2>
      </div>
      <div class="search-wrap">
        <label for="route-search">Search route or registration</label>
        <input id="route-search" type="search" value="${esc(searchTerm)}" placeholder="Search plate or destination">
      </div>
    </div>
    <div id="bus-cards-grid" class="grid"></div>
  `;

  document.getElementById('live-bus-select').onchange = (e) => {
    selectedBusId = e.target.value || null;
    syncLiveViews(true);
  };
  document.getElementById('follow-bus-toggle').onchange = (e) => {
    followSelected = e.target.checked;
  };
  document.getElementById('route-search').oninput = (e) => {
    searchTerm = e.target.value;
    drawBusCards();
  };
  document.getElementById('manual-refresh').onclick = async () => {
    await refreshLiveDataInPlace();
    notify('Live bus data synchronized');
  };

  syncLiveViews(true);
}

function stopGPS() {
  if (watch !== null) navigator.geolocation.clearWatch(watch);
  watch = null;
}

async function action(fn) {
  try {
    await fn();
    await dashboard();
  } catch (e) {
    notify(e.message);
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && BD.session && currentUser) {
    refreshLiveDataInPlace();
    if (!rtSub) ensureRealtimeStarted();
  }
});

window.addEventListener('online', () => {
  if (BD.session && currentUser) {
    rtSub?.reconnect?.();
    refreshLiveDataInPlace();
  }
});

if (document.getElementById('workspace')) {
  document.getElementById('logout').onclick = async () => {
    stopGPS();
    stopRealtime();
    await BD.logout().catch(() => {});
    location.reload();
  };
  if (BD.session) dashboard();
  else mountAuth(document.getElementById('workspace'));
}

if (typeof window !== 'undefined') {
  window.__BD_LIVE__ = {
    formatAge,
    getHardwareInfo,
    getLocationFreshness,
    applyRealtimeChange,
    state,
  };
}
