// Test helper for the Onshape bridge (tests/ui46.py): runs on one machine, no internet
//   :8711  static files of the repo (MeshExpert index.html + onshape.html)
//   :8712  the real onshape/worker.js (Cloudflare Worker code) under Node
//   :8713  a fake Onshape (OAuth + the API calls the bridge uses); GET /_log shows what it received
// Run: node tests/onshape_mock.mjs <repo folder> <STEP file to serve>
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
const ROOT = path.resolve(process.argv[2]), STEP = fs.readFileSync(process.argv[3]);
const worker = (await import(pathToFileURL(path.join(ROOT, 'onshape/worker.js')).href)).default;
const A = 'http://127.0.0.1:8711', W = 'http://127.0.0.1:8712', O = 'http://127.0.0.1:8713';
const env = { ONSHAPE_CLIENT_ID: 'cid', ONSHAPE_CLIENT_SECRET: 'csecret', ALLOWED_ORIGINS: A, ONSHAPE_OAUTH_URL: O + '/oauth', ONSHAPE_API_URL: O };
const LOG = [];
function body(req) { return new Promise(ok => { const c = []; req.on('data', d => c.push(d)); req.on('end', () => ok(Buffer.concat(c))); }); }
// tiny binary STL: one tetrahedron
function stl() { const t = [[0,0,0],[10,0,0],[0,10,0],[0,0,10]], F = [[0,2,1],[0,1,3],[0,3,2],[1,2,3]], b = Buffer.alloc(84 + 50 * 4); b.writeUInt32LE(4, 80);
  F.forEach((f, i) => { let o = 84 + 50 * i + 12; for (const v of f) for (const x of t[v]) { b.writeFloatLE(x, o); o += 4; } }); return b; }
http.createServer((req, res) => {          // static
  const p = path.join(ROOT, decodeURIComponent(new URL(req.url, A).pathname));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': p.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' }); fs.createReadStream(p).pipe(res);
}).listen(8711);
http.createServer(async (req, res) => {    // worker
  const b = await body(req);
  const r = await worker.fetch(new Request(W + req.url, { method: req.method, headers: req.headers, body: req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS' ? undefined : b }), env);
  const h = {}; r.headers.forEach((v, k) => { h[k] = v; }); res.writeHead(r.status, h); res.end(Buffer.from(await r.arrayBuffer()));
}).listen(8712);
const trans = {};
http.createServer(async (req, res) => {    // fake Onshape
  const u = new URL(req.url, O), b = await body(req), auth = req.headers.authorization || '';
  LOG.push({ m: req.method, p: u.pathname + u.search, auth, ct: req.headers['content-type'] || '', n: b.length, body: b.length < 4000 ? b.toString() : '' });
  const json = (o, s) => { res.writeHead(s || 200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (u.pathname === '/_log') return json(LOG);
  if (u.pathname === '/oauth/authorize') { res.writeHead(302, { Location: u.searchParams.get('redirect_uri') + '?code=CODE1&state=' + encodeURIComponent(u.searchParams.get('state')) }); return res.end(); }
  if (u.pathname === '/oauth/token') { const q = new URLSearchParams(b.toString());
    if (q.get('client_secret') !== 'csecret') return json({ error: 'bad secret' }, 401);
    if (q.get('grant_type') === 'authorization_code' && q.get('code') === 'CODE1') return json({ access_token: 'AT1', refresh_token: 'RT1', expires_in: 3600 });
    if (q.get('grant_type') === 'refresh_token' && q.get('refresh_token') === 'RT1') return json({ access_token: 'AT2', refresh_token: 'RT2', expires_in: 3600 });
    return json({ error: 'bad grant' }, 400); }
  if (u.pathname === '/dl/part.stl') { if (auth !== 'Bearer AT1' && auth !== 'Bearer AT2') { res.writeHead(401); return res.end(); } res.writeHead(200, { 'Content-Type': 'application/octet-stream' }); return res.end(stl()); }
  if (!/^Bearer AT[12]$/.test(auth)) { res.writeHead(401); return res.end('no auth'); }
  const P = u.pathname;
  if (P === '/api/v6/users/sessioninfo') return json({ name: 'Test User' });
  if (P === '/api/v6/documents') return json({ items: [{ id: 'D1', name: 'Gear box', modifiedAt: '2026-12-13T00:00:00Z', defaultWorkspace: { id: 'W1' } }, { id: 'D2', name: 'Other', modifiedAt: '2026-12-01T00:00:00Z', defaultWorkspace: { id: 'W2' } }] });
  if (P === '/api/v6/documents/d/D1/w/W1/elements') return json([{ id: 'E1', name: 'Part Studio 1' }]);
  if (P === '/api/v6/parts/d/D1/w/W1/e/E1') return json([{ partId: 'JHD', name: 'Housing', bodyType: 'solid' }, { partId: 'JKD', name: 'Pin', bodyType: 'solid' }]);
  if (P === '/api/v6/parts/d/D1/w/W1/e/E1/partid/JKD/stl') { res.writeHead(307, { Location: O + '/dl/part.stl' }); return res.end(); }
  if (P === '/api/v6/partstudios/d/D1/w/W1/e/E1/translations' && req.method === 'POST') { trans.T1 = { requestState: 'ACTIVE', n: 0, resultExternalDataIds: ['X1'] }; return json({ id: 'T1' }); }
  if (P === '/api/v6/translations/d/D1/w/W1' && req.method === 'POST') { trans.T2 = { requestState: 'ACTIVE', n: 0, resultElementIds: ['E9'] }; return json({ id: 'T2' }); }
  let m = /^\/api\/v6\/translations\/(T\d)$/.exec(P);
  if (m && trans[m[1]]) { const t = trans[m[1]]; if (++t.n > 1) t.requestState = 'DONE'; return json(t); }
  if (P === '/api/v6/documents/d/D1/externaldata/X1') { res.writeHead(200, { 'Content-Type': 'application/octet-stream' }); return res.end(STEP); }
  json({ message: 'not mocked ' + P }, 404);
}).listen(8713);
console.log('ready');
