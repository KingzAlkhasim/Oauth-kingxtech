// The app calls the API on site.kingxtech.name.ng, which also serves published sites at /<slug>/.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';

process.env.VERCEL = '1'; // keep server.ts from opening its own port

const getAsSiteHost = (port: number, path: string) => new Promise<{ status: number; body: string }>((resolve, reject) => {
  http.get({ host: '127.0.0.1', port, path, headers: { host: 'site.kingxtech.name.ng' } }, (res) => {
    let body = '';
    res.on('data', (c) => { body += c; });
    res.on('end', () => resolve({ status: res.statusCode ?? 0, body }));
  }).on('error', reject);
});

test('GET API routes from the mounted routers are not read as a published site', async () => {
  const mod = await import('../api/index');
  const app = ((mod as { default?: unknown }).default ?? mod) as http.RequestListener;
  const server = http.createServer(app).listen(0);
  try {
    const { port } = server.address() as AddressInfo;
    for (const path of ['/api/project-servers/overview', '/api/project-servers/usage', '/api/transfers/pending', '/api/projects/x/members']) {
      const res = await getAsSiteHost(port, path);
      assert.equal(res.status, 401, `${path} -> ${res.status} ${res.body}`);
    }
  } finally {
    server.close();
  }
});
