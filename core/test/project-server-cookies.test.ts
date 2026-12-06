import assert from 'node:assert/strict';
import test from 'node:test';
import { cookiePrefix, requestCookieHeader, rewriteSetCookies, serverBasePath } from '../src/services/projectServerCookies';

const A = '11111111-1111-1111-1111-111111111111';
const B = '22222222-2222-2222-2222-222222222222';

test("a project only receives its own cookies, with the prefix removed", () => {
  const raw = `sb-session=secret; ${cookiePrefix(A)}sid=abc; ${cookiePrefix(B)}sid=other; theme=dark; ${cookiePrefix(A)}cart=1`;
  assert.equal(requestCookieHeader(raw, A), 'sid=abc; cart=1');
  assert.equal(requestCookieHeader(raw, B), 'sid=other');
  assert.equal(requestCookieHeader('sb-session=secret', A), undefined);
});

test('set-cookie is renamed, scoped to the project path and made Secure', () => {
  const [c] = rewriteSetCookies(['sid=abc; Domain=.kingxtech.name.ng; Path=/; HttpOnly; Max-Age=3600; SameSite=None'], A);
  assert.ok(c.startsWith(`${cookiePrefix(A)}sid=abc`));
  assert.ok(c.includes(`Path=${serverBasePath(A)}`));
  assert.ok(c.includes('Secure') && c.includes('HttpOnly') && c.includes('Max-Age=3600') && c.includes('SameSite=Lax'));
  assert.ok(!/Domain=/i.test(c) && !c.includes('Path=/;'));
});

test('bad or excessive cookies are dropped', () => {
  assert.deepEqual(rewriteSetCookies(['no-equals', 'bad name=1', 'ok=1\r\nSet-Cookie: x=2'], A), []);
  const many = Array.from({ length: 25 }, (_, i) => `c${i}=1`);
  assert.equal(rewriteSetCookies(many, A).length, 10);
});

test('a cookie cannot be used to overwrite a KingxTech cookie name', () => {
  const [c] = rewriteSetCookies(['sb-access-token=evil'], A);
  assert.ok(c.startsWith(`${cookiePrefix(A)}sb-access-token=evil`));
});
