// MeshExpert <-> Onshape: a small Cloudflare Worker that
//   1. runs the Onshape OAuth sign-in (it keeps the Client Secret, which must never be in the public web page),
//   2. passes API calls from the bridge page (onshape.html) to https://cad.onshape.com/api/... and adds the CORS
//      headers the browser needs (Onshape does not allow calls straight from another web site).
// It stores nothing: the tokens go back to the bridge page, which sends them with every call.
//
// Settings (Cloudflare dashboard > Worker > Settings > Variables, or wrangler.toml / `wrangler secret put`):
//   ONSHAPE_CLIENT_ID      (variable)  OAuth client id from dev-portal.onshape.com
//   ONSHAPE_CLIENT_SECRET  (secret)    OAuth client secret from dev-portal.onshape.com
//   ALLOWED_ORIGINS        (variable)  web sites allowed to use this Worker, comma separated,
//                                      e.g. "https://tonynguyen91.github.io"
// The OAuth app's Redirect URL in the dev portal must be  https://<this worker>/callback

// Onshape addresses (ONSHAPE_OAUTH_URL / ONSHAPE_API_URL override them, only for tests/onshape_mock.js)
let OAUTH = 'https://oauth.onshape.com/oauth';
let API_HOST = 'https://cad.onshape.com';

export default {
  async fetch(req, env) {
    if (env.ONSHAPE_OAUTH_URL) OAUTH = env.ONSHAPE_OAUTH_URL;
    if (env.ONSHAPE_API_URL) API_HOST = env.ONSHAPE_API_URL;
    const url = new URL(req.url);
    const origins = String(env.ALLOWED_ORIGINS || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
    try {
      if (url.pathname === '/login') return login(url, env, origins);
      if (url.pathname === '/callback') return await callback(url, env, origins);
      const origin = req.headers.get('Origin') || '';
      const cors = origins.includes(origin) ? corsHeaders(origin) : null;
      if (req.method === 'OPTIONS') return new Response(null, { status: cors ? 204 : 403, headers: cors || {} });
      if (!cors) return new Response('Origin not allowed', { status: 403 });
      if (url.pathname === '/refresh' && req.method === 'POST') return await refresh(req, env, cors);
      if (url.pathname.startsWith('/api/')) return await proxy(req, url, cors);
      return new Response('Not found', { status: 404, headers: cors });
    } catch (e) {
      return new Response('Worker error: ' + (e && e.message || e), { status: 500 });
    }
  }
};

function corsHeaders(origin) {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type, Accept',
    'Access-Control-Expose-Headers': 'Content-Disposition, Content-Type',
    'Access-Control-Max-Age': '600',
    'Vary': 'Origin'
  };
}
function b64u(s) { return btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function unb64u(s) { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return decodeURIComponent(escape(atob(s))); }
function allowedReturn(ret, origins) {
  try { const u = new URL(ret); return origins.includes(u.origin) ? u : null; } catch (e) { return null; }
}

// /login?return=<page to come back to>&nonce=<random from the page>  ->  Onshape's sign-in page
function login(url, env, origins) {
  const ret = allowedReturn(url.searchParams.get('return') || '', origins);
  if (!ret) return new Response('return URL not allowed', { status: 400 });
  const state = b64u(JSON.stringify({ r: ret.href, n: url.searchParams.get('nonce') || '' }));
  const q = new URLSearchParams({ response_type: 'code', client_id: env.ONSHAPE_CLIENT_ID, redirect_uri: url.origin + '/callback', state: state });
  return Response.redirect(OAUTH + '/authorize?' + q, 302);
}

// Onshape sends the user back here with a one-time code: trade it for tokens, then go back to the page with the
// tokens in the #fragment (a fragment is never sent to any server; the page removes it from the address bar)
async function callback(url, env, origins) {
  let st;
  try { st = JSON.parse(unb64u(url.searchParams.get('state') || '')); } catch (e) { return new Response('bad state', { status: 400 }); }
  const ret = allowedReturn(st.r || '', origins);
  if (!ret) return new Response('return URL not allowed', { status: 400 });
  const back = function (o) { ret.hash = 'os=' + b64u(JSON.stringify(Object.assign({ n: st.n }, o))); return Response.redirect(ret.href, 302); };
  const code = url.searchParams.get('code');
  if (!code) return back({ error: url.searchParams.get('error') || 'no code' });
  const r = await fetch(OAUTH + '/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code: code, client_id: env.ONSHAPE_CLIENT_ID, client_secret: env.ONSHAPE_CLIENT_SECRET, redirect_uri: url.origin + '/callback' })
  });
  const t = await r.json().catch(function () { return {}; });
  if (!r.ok || !t.access_token) return back({ error: t.error_description || t.error || ('token HTTP ' + r.status) });
  return back({ access_token: t.access_token, refresh_token: t.refresh_token, expires_in: t.expires_in });
}

// POST /refresh {refresh_token}  ->  new tokens (the access token lives 60 minutes)
async function refresh(req, env, cors) {
  const b = await req.json().catch(function () { return {}; });
  if (!b.refresh_token) return new Response('{"error":"no refresh_token"}', { status: 400, headers: Object.assign({ 'Content-Type': 'application/json' }, cors) });
  const r = await fetch(OAUTH + '/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: b.refresh_token, client_id: env.ONSHAPE_CLIENT_ID, client_secret: env.ONSHAPE_CLIENT_SECRET })
  });
  return new Response(await r.text(), { status: r.status, headers: Object.assign({ 'Content-Type': 'application/json' }, cors) });
}

// /api/... -> https://cad.onshape.com/api/... with the caller's own Bearer token. Downloads (STL, files) answer
// with a redirect to another Onshape host that needs the token again, so redirects are followed here.
async function proxy(req, url, cors) {
  const auth = req.headers.get('Authorization') || '';
  if (!/^Bearer \S+$/.test(auth)) return new Response('Missing Bearer token', { status: 401, headers: cors });
  const h = { 'Authorization': auth, 'Accept': req.headers.get('Accept') || 'application/json' };
  const ct = req.headers.get('Content-Type'); if (ct) h['Content-Type'] = ct;
  const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : await req.arrayBuffer();
  let target = API_HOST + url.pathname + url.search, r;
  for (let hop = 0; hop < 5; hop++) {
    r = await fetch(target, { method: hop ? 'GET' : req.method, headers: h, body: hop ? undefined : body, redirect: 'manual' });
    if (r.status < 300 || r.status > 399 || !r.headers.get('Location')) break;
    const next = new URL(r.headers.get('Location'), target);
    if (!/(^|\.)onshape\.com$/.test(next.hostname) && next.origin !== new URL(API_HOST).origin) delete h['Authorization'];   // never hand the token to another site
    target = next.href;
  }
  const out = new Headers(cors);
  for (const k of ['Content-Type', 'Content-Disposition']) { const v = r.headers.get(k); if (v) out.set(k, v); }
  return new Response(r.body, { status: r.status, headers: out });
}
