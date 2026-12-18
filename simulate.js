// UI demonstration only. No network, persistent storage or access control.
const accounts = new Map();
let active;

async function verifier(password, salt) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password),
    'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({
    name: 'PBKDF2', hash: 'SHA-256', iterations: 600000, salt
  }, key, 256);
  return new Uint8Array(bits).join(',');
}

async function simulate(path, account, presented) {
  const reply = (status, data) => Response.json(data, { status });
  if (account) {
    const { username, password } = account;
    const record = accounts.get(username);
    if (path === '/register') {
      if (record) return reply(409, { error: 'Username taken' });
      const salt = crypto.getRandomValues(new Uint8Array(16));
      accounts.set(username, { salt, hash: await verifier(password, salt) });
      return reply(201, { username });
    }
    if (!record || record.hash !== await verifier(password, record.salt))
      return reply(401, { error: 'Invalid credentials' });
    active = { username, token: crypto.randomUUID(), expires: Date.now() + lifetime * 1000 };
    return reply(200, { token: active.token, expiresIn: lifetime });
  }
  if (!active || presented !== active.token || Date.now() >= active.expires)
    return reply(401, { error: 'Sign in required' });
  if (path === '/me') return reply(200, { username: active.username });
  active = null;
  return new Response(null, { status: 204 });
}
