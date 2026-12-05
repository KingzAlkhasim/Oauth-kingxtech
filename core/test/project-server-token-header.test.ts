import assert from 'node:assert/strict';
import http from 'node:http';
import { test, before, after } from 'node:test';
import { createGate, GATE_LIMITS } from '../src/services/projectGateRuntime.js';
import { deriveProjectKey, signRequest, CREDENTIAL_HEADER } from '../src/services/projectServerAuth.js';
import { buildForwardHeaders } from '../src/services/projectServerPolicy.js';

// Mirrors what a client (e.g. a Colab notebook) sends through the gateway: the incoming request headers are filtered by
// buildForwardHeaders, signed the way proxyToServer signs them, sent to the real in-sandbox gate, and finally reach a
// project server that guards /health and /register with an x-token header.
const MASTER = 'm'.repeat(40);
const PID_A = '11111111-1111-1111-1111-111111111111';
const PID_B = '22222222-2222-2222-2222-222222222222';
const TOKEN = 'Tok3n-with_symbols.20chars==';

let up: http.Server; let gateA: ReturnType<typeof createGate>; let gateB: ReturnType<typeof createGate>;
let portA = 0; let portB = 0;
const listen = (s: http.Server) => new Promise<number>((r) => s.listen(0, '127.0.0.1', () => r((s.address() as any).port)));

before(async () => {
  up = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (d) => chunks.push(d));
    req.on('end', () => {
      const body = Buffer.concat(chunks).toString();
      const json = (status: number, obj: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
      const guarded = req.url === '/health' || req.url === '/register';
      if (guarded && req.headers['x-token'] !== TOKEN) { json(401, { error: 'Wrong token.' }); return; }
      json(200, { ok: true, url: req.url, body, seenToken: req.headers['x-token'] ?? null, seenKx: req.headers[CREDENTIAL_HEADER] ?? null, cookie: req.headers.cookie ?? null, vercel: req.headers['x-vercel-id'] ?? null });
    });
  });
  const upPort = await listen(up);
  gateA = createGate({ projectId: PID_A, keyHex: deriveProjectKey(MASTER, PID_A), listenPort: 0, upstreamPort: upPort, listenHost: '127.0.0.1', ...GATE_LIMITS });
  gateB = createGate({ projectId: PID_B, keyHex: deriveProjectKey(MASTER, PID_B), listenPort: 0, upstreamPort: upPort, listenHost: '127.0.0.1', ...GATE_LIMITS });
  portA = await new Promise<number>((r) => gateA.server.listen(0, '127.0.0.1', () => r((gateA.server.address() as any).port)));
  portB = await new Promise<number>((r) => gateB.server.listen(0, '127.0.0.1', () => r((gateB.server.address() as any).port)));
});
after(async () => { await gateA.close(); await gateB.close(); up.close(); });

/** Sends one request the way the gateway does. */
async function viaGateway(opts: { method?: string; path: string; headers?: Record<string, string>; body?: string; projectId?: string; port?: number }) {
  const method = opts.method ?? 'GET';
  const projectId = opts.projectId ?? PID_A;
  const body = opts.body ? Buffer.from(opts.body) : undefined;
  const forwarded = buildForwardHeaders(opts.headers ?? {}, '203.0.113.7');
  const credential = signRequest({ keyHex: deriveProjectKey(MASTER, projectId), projectId, method, url: opts.path, body });
  const res = await fetch(`http://127.0.0.1:${opts.port ?? portA}${opts.path}`, { method, headers: { ...forwarded, [CREDENTIAL_HEADER]: credential }, body: body ? new Uint8Array(body) : undefined });
  return { status: res.status, json: (await res.json()) as any };
}

test('x-token reaches the project server unchanged (either capitalisation)', async () => {
  for (const name of ['x-token', 'X-Token']) {
    const r = await viaGateway({ path: '/health', headers: { [name.toLowerCase()]: TOKEN } });
    assert.equal(r.status, 200);
    assert.equal(r.json.seenToken, TOKEN);
  }
});

test('/health accepts the correct token and rejects a missing or wrong one', async () => {
  assert.equal((await viaGateway({ path: '/health', headers: { 'x-token': TOKEN } })).status, 200);
  assert.equal((await viaGateway({ path: '/health' })).status, 401);
  assert.equal((await viaGateway({ path: '/health', headers: { 'x-token': 'nope' } })).status, 401);
});

test('/register accepts the correct token with its JSON body intact', async () => {
  const body = JSON.stringify({ name: 'colab-1' });
  const ok = await viaGateway({ method: 'POST', path: '/register', headers: { 'x-token': TOKEN, 'content-type': 'application/json' }, body });
  assert.equal(ok.status, 200);
  assert.equal(ok.json.body, body);
  const bad = await viaGateway({ method: 'POST', path: '/register', headers: { 'content-type': 'application/json' }, body });
  assert.equal(bad.status, 401);
});

test('other routes still work and the gateway credential, cookies and platform headers stay out', async () => {
  const r = await viaGateway({ path: '/anything?a=1', headers: { cookie: 'sb=secret', 'x-vercel-id': 'abc', 'x-kx-auth': 'forged', 'x-forwarded-host': 'evil' } });
  assert.equal(r.status, 200);
  assert.equal(r.json.url, '/anything?a=1');
  assert.equal(r.json.cookie, null);
  assert.equal(r.json.vercel, null);
  assert.equal(r.json.seenKx, null); // the gate strips its own credential before project code sees it
});

test('other projects stay isolated: a credential for one project is rejected by another', async () => {
  const forwarded = buildForwardHeaders({ 'x-token': TOKEN }, '203.0.113.7');
  const credentialForA = signRequest({ keyHex: deriveProjectKey(MASTER, PID_A), projectId: PID_A, method: 'GET', url: '/health' });
  const res = await fetch(`http://127.0.0.1:${portB}/health`, { headers: { ...forwarded, [CREDENTIAL_HEADER]: credentialForA } });
  assert.equal(res.status, 401);
  assert.equal((await viaGateway({ path: '/health', headers: { 'x-token': TOKEN }, projectId: PID_B, port: portB })).status, 200);
});
