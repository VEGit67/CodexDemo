import { createServer } from 'node:http';
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

import { readFileSync } from 'node:fs';

const assets = new Map([
  ['/', 'index.html', 'text/html'],
  ['/style.css', 'style.css', 'text/css'],
  ['/app.js', 'app.js', 'text/javascript']
].map(([path, file, type]) => [
  path, { type, content: readFileSync(new URL('./web/' + file, import.meta.url)) }
]));

const derive = promisify(scrypt);
const digest = token => createHash('sha256').update(token).digest('hex');
const ttl = 1800;

function hashPassword(password, salt) {
  return derive(password, salt, 64, { N: 131072, r: 8, p: 1, maxmem: 160 * 1024 ** 2 });
}

async function credentials(req) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') return;
  let body = '';
  req.setEncoding('utf8');
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 4096) return;
  }
  let data;
  try { data = JSON.parse(body); } catch { return; }
  if (typeof data?.username !== 'string' || !/^[a-zA-Z0-9_]{3,32}$/.test(data.username)) return;
  if (typeof data.password !== 'string' || data.password.length < 15 || data.password.length > 128) return;
  return data;
}

export function makeServer(now = Date.now) {
  const users = new Map();
  const sessions = new Map();
  const dummy = { salt: randomBytes(16), hash: Buffer.alloc(64) };

  async function route(req, send) {
    const path = req.method + ' ' + req.url;
    if (path === 'POST /register' || path === 'POST /login') {
      const input = await credentials(req);
      if (!input) return send(400, { error: 'Invalid JSON or credential format' });
      const { username, password } = input;
      if (path === 'POST /register') {
        const salt = randomBytes(16);
        const hash = await hashPassword(password, salt);
        if (users.has(username)) return send(409, { error: 'Username taken' });
        users.set(username, { salt, hash });
        return send(201, { username });
      }

      const user = users.get(username) ?? dummy;
      const candidate = await hashPassword(password, user.salt);
      if (!timingSafeEqual(candidate, user.hash) || user === dummy)
        return send(401, { error: 'Invalid credentials' });

      const token = randomBytes(32).toString('base64url');
      const key = digest(token);
      sessions.set(key, { username, expires: now() + ttl * 1000 });
      setTimeout(() => sessions.delete(key), ttl * 1000).unref();
      return send(200, { token, expiresIn: ttl });
    }

    if (path !== 'GET /me' && path !== 'POST /logout')
      return send(404, { error: 'Unknown route' });

    const match = /^Bearer ([\w-]{43})$/i.exec(req.headers.authorization ?? '');
    const key = match && digest(match[1]);
    const session = sessions.get(key);
    if (!session || session.expires <= now()) {
      sessions.delete(key);
      return send(401, { error: 'Sign in required' });
    }
    if (path === 'GET /me') return send(200, { username: session.username });
    sessions.delete(key);
    send(204);
  }

  return createServer((req, res) => {
    const asset = req.method === 'GET' && assets.get(req.url.split('?')[0]);
    if (asset) {
      res.writeHead(200, {
        'Content-Type': asset.type + '; charset=utf-8',
        'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff'
      });
      return res.end(asset.content);
    }
    function send(status, data) {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(data));
    }
    route(req, send).catch(() => send(500, { error: 'Server error' }));
  });
}

if (import.meta.main) {
  makeServer().listen(3000, '127.0.0.1', () => console.log('Listening on http://127.0.0.1:3000'));
}
