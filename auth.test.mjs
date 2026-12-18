import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { makeServer, ttl } from './server.mjs';

test('credential checks, independent sessions, revocation and expiry', async t => {
  let now = 0;
  const server = makeServer(() => now);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const base = 'http://127.0.0.1:' + server.address().port;
  const account = { username: 'reader', password: randomUUID() };

  async function check(path, expected, body, token) {
    const response = await fetch(base + path, {
      method: path === '/me' ? 'GET' : 'POST',
      headers: { 'Content-Type': 'application/json',
        ...(token && { Authorization: 'Bearer ' + token }) },
      body: JSON.stringify(body)
    });
    assert.equal(response.status, expected, path);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    if (expected !== 204) return response.json();
  }

  await check('/register', 400, { ...account, password: 'short' });
  await check('/login', 401, account);
  assert.deepEqual(await check('/register', 201, account), { username: 'reader' });
  await check('/register', 409, account);
  await check('/login', 401, { ...account, password: randomUUID() });
  await check('/me', 401);
  const first = await check('/login', 200, account);
  const second = await check('/login', 200, account);
  assert.notEqual(first.token, second.token);
  await check('/logout', 204, undefined, first.token);
  await check('/me', 401, undefined, first.token);
  assert.equal(second.expiresIn, ttl);
  now = ttl * 1000 - 1;
  assert.deepEqual(await check('/me', 200, undefined, second.token), { username: 'reader' });
  now++;
  await check('/me', 401, undefined, second.token);
});

test('serves the browser client and restricts file access to public assets', async t => {
  const server = makeServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const base = 'http://127.0.0.1:' + server.address().port;
  for (const [path, type] of [['/', 'text/html'], ['/app.js', 'text/javascript'], ['/style.css', 'text/css']]) {
    const response = await fetch(base + path);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type').split(';')[0], type);
    assert.ok(response.headers.has('content-security-policy'));
    assert.ok((await response.text()).length);
  }
  assert.equal((await fetch(base + '/server.mjs')).status, 404);
});

test('health remains available under the shared authentication limit', async t => {
  const server = makeServer(() => 1);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const base = 'http://127.0.0.1:' + server.address().port;
  const responses = await Promise.all(Array.from({ length: 3 }, () =>
    fetch(base + '/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'test', password: randomUUID() })
    })));
  assert.ok(responses.some(response => response.status === 429));
  assert.deepEqual(await (await fetch(base + '/healthz')).json(), { ok: true });
});
