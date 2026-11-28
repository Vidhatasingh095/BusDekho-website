'use strict';
window.BD = (() => {
  const url = 'https://mtvxgtxsosjdyojgerfl.supabase.co';
  const key = 'sb_publishable_hUFtU8wU-xkmdK-FOTbHrA__V585yab';
  let session, refreshing;
  let remember = localStorage.getItem('bd-remember') !== 'false';
  try {
    session = JSON.parse((remember ? localStorage : sessionStorage).getItem('bd-session'));
  } catch {}

  const tokenListeners = new Set();
  function notifyTokenListeners(nextToken) {
    tokenListeners.forEach((fn) => {
      try { fn(nextToken); } catch {}
    });
  }

  function save(s) {
    session = s;
    if (!s) {
      localStorage.removeItem('bd-session');
      sessionStorage.removeItem('bd-session');
      notifyTokenListeners(null);
      return;
    }
    (remember ? sessionStorage : localStorage).removeItem('bd-session');
    (remember ? localStorage : sessionStorage).setItem('bd-session', JSON.stringify(s));
    notifyTokenListeners(s.access_token || null);
  }

  function setRemember(v) {
    remember = Boolean(v);
    localStorage.setItem('bd-remember', String(remember));
    if (session) save(session);
  }

  async function request(path, method = 'GET', body, auth = true, extra = {}) {
    if (auth && session?.expires_at < Date.now() / 1000 + 30) {
      if (!refreshing) {
        refreshing = request(
          '/auth/v1/token?grant_type=refresh_token',
          'POST',
          { refresh_token: session.refresh_token },
          false,
        )
          .then((r) => save({ ...r, expires_at: Date.now() / 1000 + r.expires_in }))
          .catch((e) => {
            save(null);
            throw e;
          })
          .finally(() => {
            refreshing = null;
          });
      }
      await refreshing;
    }
    const response = await fetch(url + path, {
      method,
      headers: {
        apikey: key,
        'Content-Type': 'application/json',
        ...(auth && session ? { Authorization: 'Bearer ' + session.access_token } : {}),
        ...extra,
      },
      ...(body !== undefined && body !== null ? { body: JSON.stringify(body) } : {}),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      throw Error(
        data?.msg || data?.message || data?.error_description || data?.error || 'Request failed. Please retry.',
      );
    }
    return data;
  }

  function accept(r) {
    if (!r?.access_token || !r?.refresh_token) {
      throw Error('Login did not return a valid session. Please try again.');
    }
    save({ ...r, expires_at: Date.now() / 1000 + r.expires_in });
  }

  const base64url = (bytes) =>
    btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

  const appUrl = (file) => {
    const p = location.pathname || '/';
    const base = p === '/' ? '' : p.endsWith('/') ? p.slice(0, -1) : /\.html$/i.test(p) ? p.replace(/\/[^/]*$/, '') : p;
    return location.origin + base + '/' + file;
  };

  async function google() {
    const settings = await request('/auth/v1/settings', 'GET', null, false);
    if (!settings.external?.google) {
      throw Error('Google sign-in is awaiting setup. Please use email and password for now.');
    }
    const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
    const challenge = base64url(
      new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))),
    );
    sessionStorage.setItem('bd-oauth', JSON.stringify({ verifier, created: Date.now() }));
    const target = new URL(url + '/auth/v1/authorize');
    target.search = new URLSearchParams({
      provider: 'google',
      redirect_to: appUrl('auth-callback.html'),
      scopes: 'openid email profile',
      code_challenge: challenge,
      code_challenge_method: 's256',
    }).toString();
    location.assign(target.href);
  }

  async function completeOAuth() {
    const q = new URLSearchParams(location.search);
    const code = q.get('code');
    const error = q.get('error_description') || q.get('error');
    history.replaceState(null, '', location.pathname);
    let flow;
    try {
      flow = JSON.parse(sessionStorage.getItem('bd-oauth'));
    } catch {}
    sessionStorage.removeItem('bd-oauth');
    if (error) {
      throw Error('Google sign-in was cancelled or could not be completed. Please try again.');
    }
    if (!code || !flow?.verifier || Date.now() - flow.created > 10 * 60 * 1000) {
      throw Error('This sign-in link has expired. Start Google sign-in again in this browser.');
    }
    const r = await request(
      '/auth/v1/token?grant_type=pkce',
      'POST',
      { auth_code: code, code_verifier: flow.verifier },
      false,
    );
    accept(r);
  }

  // Zero-dependency Supabase Realtime v2 (Phoenix Channels) client with auto-reconnect
  function subscribeRealtime({ tables = ['locations', 'trips'], onChange, onStatus } = {}) {
    if (typeof WebSocket === 'undefined') {
      onStatus?.('disconnected');
      return { close() {} };
    }

    const topic = 'realtime:busdekho-live';
    const wsBase = url.replace(/^http/, 'ws') + '/realtime/v1/websocket?apikey=' + encodeURIComponent(key) + '&vsn=1.0.0';
    let ws = null;
    let closed = false;
    let refCounter = 1;
    let attempt = 0;
    let heartbeatTimer = null;
    let reconnectTimer = null;

    const nextRef = () => String(refCounter++);
    const sendMsg = (msg) => {
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(msg));
      }
    };

    const onTokenChange = (nextToken) => {
      if (nextToken && ws && ws.readyState === WebSocket.OPEN) {
        sendMsg({
          topic,
          event: 'access_token',
          payload: { access_token: nextToken },
          ref: nextRef(),
        });
      }
    };
    tokenListeners.add(onTokenChange);

    function cleanupSocket() {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
      if (ws) {
        ws.onopen = null;
        ws.onmessage = null;
        ws.onerror = null;
        ws.onclose = null;
        try { ws.close(); } catch {}
        ws = null;
      }
    }

    function scheduleReconnect() {
      if (closed) return;
      clearTimeout(reconnectTimer);
      const delay = Math.min(30000, 1500 * Math.pow(2, Math.min(attempt, 5)));
      attempt++;
      onStatus?.('reconnecting');
      reconnectTimer = setTimeout(connect, delay);
    }

    function connect() {
      if (closed) return;
      cleanupSocket();
      onStatus?.(attempt === 0 ? 'connecting' : 'reconnecting');

      try {
        ws = new WebSocket(wsBase);
      } catch {
        scheduleReconnect();
        return;
      }

      ws.onopen = () => {
        attempt = 0;
        sendMsg({
          topic,
          event: 'phx_join',
          payload: {
            config: {
              broadcast: { self: false },
              presence: { key: '' },
              postgres_changes: tables.map((table) => ({
                event: '*',
                schema: 'public',
                table,
              })),
            },
            ...(session?.access_token ? { access_token: session.access_token } : {}),
          },
          ref: nextRef(),
        });

        heartbeatTimer = setInterval(() => {
          sendMsg({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: nextRef() });
        }, 25000);
      };

      ws.onmessage = (event) => {
        let msg;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }
        if (msg.event === 'phx_reply' && msg.topic === topic) {
          if (msg.payload?.status === 'ok') onStatus?.('connected');
          else onStatus?.('error');
          return;
        }
        if (msg.event === 'postgres_changes' && msg.payload?.data) {
          onChange?.(msg.payload.data);
        }
      };

      ws.onerror = () => {
        onStatus?.('error');
      };

      ws.onclose = () => {
        cleanupSocket();
        if (!closed) scheduleReconnect();
      };
    }

    connect();

    return {
      close() {
        closed = true;
        clearTimeout(reconnectTimer);
        tokenListeners.delete(onTokenChange);
        cleanupSocket();
        onStatus?.('disconnected');
      },
      reconnect() {
        if (closed) return;
        attempt = 0;
        clearTimeout(reconnectTimer);
        connect();
      },
    };
  }

  window.addEventListener('storage', (event) => {
    if (event.key === 'bd-session' && remember) {
      try {
        session = JSON.parse(event.newValue);
      } catch {
        session = null;
      }
      if (!session && location.pathname.endsWith('/roles.html')) location.reload();
    }
  });

  const send = (phone, create = true) =>
    request('/auth/v1/otp', 'POST', { phone, create_user: create }, false);

  const verify = async (phone, token) => {
    accept(await request('/auth/v1/verify', 'POST', { phone, token, type: 'sms' }, false));
  };

  const logout = async () => {
    try {
      await request('/auth/v1/logout', 'POST');
    } finally {
      save(null);
      sessionStorage.removeItem('bd-oauth');
      sessionStorage.removeItem('bd-requested-role');
    }
  };

  const auth = {
    async signInWithOtp({ phone, options = {} } = {}) {
      try {
        const data = await send(phone, options.shouldCreateUser !== false);
        return { data: data || { user: null, session: null }, error: null };
      } catch (error) {
        return { data: null, error };
      }
    },
    async verifyOtp({ phone, token, type = 'sms' } = {}) {
      try {
        const res = await request('/auth/v1/verify', 'POST', { phone, token, type }, false);
        accept(res);
        return { data: { session, user: res.user || null }, error: null };
      } catch (error) {
        return { data: null, error };
      }
    },
    async getSession() {
      return { data: { session }, error: null };
    },
    async signOut() {
      try {
        await logout();
        return { error: null };
      } catch (error) {
        return { error };
      }
    },
  };

  return {
    url,
    key,
    auth,
    request,
    setRemember,
    google,
    completeOAuth,
    subscribeRealtime,
    get remember() {
      return remember;
    },
    get session() {
      return session;
    },
    async login(email, password) {
      accept(await request('/auth/v1/token?grant_type=password', 'POST', { email, password }, false));
    },
    async signup(email, password) {
      const r = await request(
        '/auth/v1/signup?redirect_to=' + encodeURIComponent(appUrl('website.html')),
        'POST',
        { email, password },
        false,
      );
      if (r?.access_token && r?.refresh_token) accept(r);
      return r;
    },
    send,
    verify,
    logout,
    table: (name) => request('/rest/v1/' + name),
    rpc: (fn, args = {}) => request('/rest/v1/rpc/' + fn, 'POST', args),
    insert: (name, data) =>
      request('/rest/v1/' + name, 'POST', data, true, { Prefer: 'return=representation' }),
    patch: (name, data) =>
      request('/rest/v1/' + name, 'PATCH', data, true, { Prefer: 'return=representation' }),
    upsert: (name, data) =>
      request('/rest/v1/' + name, 'POST', data, true, {
        Prefer: 'resolution=merge-duplicates,return=representation',
      }),
    remove: (name) => request('/rest/v1/' + name, 'DELETE'),
  };
})();
window.supabase = window.BD;
