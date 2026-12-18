const lifetime = 30;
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

const byId = id => document.getElementById(id);
const user = byId('user');
const password = byId('password');
const history = byId('history');
let registering = true;
let token, deadline;

function message(text, error = false) {
  byId('message').textContent = text;
  byId('message').classList.toggle('error', error);
}

function mode(register) {
  registering = register;
  byId('register').setAttribute('aria-pressed', register);
  byId('login').setAttribute('aria-pressed', !register);
  byId('submit').textContent = register ? 'Create account' : 'Sign in';
  password.autocomplete = register ? 'new-password' : 'current-password';
  password.value = '';
  message('');
}

function session(name) {
  const active = Boolean(name);
  if (!active) token = undefined;
  byId('auth').hidden = active;
  byId('profile').hidden = !active;
  byId('name').textContent = name || '';
  byId('status').textContent = active ? 'Signed in' : 'Signed out';
  byId('status').classList.toggle('active', active);
  if (!active) mode(false);
}

function tick() {
  if (!token) return;
  const seconds = Math.ceil((deadline - Date.now()) / 1000);
  if (seconds <= 0) {
    session(null);
    message('Session expired. Sign in again.');
    return;
  }
  byId('time').textContent = [Math.floor(seconds / 60), seconds % 60]
    .map(n => String(n).padStart(2, '0')).join(':');
}
setInterval(tick, 1000);
document.addEventListener('visibilitychange', tick);

function log(request, status, duration, failed) {
  const row = document.createElement('li');
  row.classList.toggle('error', failed);
  for (const value of [request, status, Math.round(duration) + ' ms']) {
    const cell = document.createElement('span');
    cell.textContent = value;
    row.append(cell);
  }
  history.prepend(row);
  if (history.children.length > 50) history.lastChild.remove();
  history.scrollTop = 0;
  byId('empty').hidden = true;
  byId('clear').disabled = false;
}

async function api(path, account) {
  const method = path === '/me' ? 'GET' : 'POST';
  const headers = account ? { 'Content-Type': 'application/json' } : { Authorization: 'Bearer ' + token };
  const start = performance.now();
  let response;
  try {
    response = await simulate(path, account, token);
  } catch {
    throw new Error('Cannot reach the API. Check the server and retry.');
  } finally {
    log(method + ' ' + path, response?.status ?? 'Offline', performance.now() - start, !response?.ok);
  }
  const data = response.status === 204 ? {} : await response.json();
  if (!response.ok) {
    if (response.status === 401 && !account) session(null);
    throw new Error(data.error || 'Request failed');
  }
  return data;
}

async function run(action) {
  const controls = document.querySelectorAll('main section:first-child button, input');
  controls.forEach(control => control.disabled = true);
  message('Working…');
  try {
    await action();
  } catch (error) {
    message(error.message, true);
  } finally {
    controls.forEach(control => control.disabled = false);
  }
}

async function checkProfile() {
  const profile = await api('/me');
  if (token) {
    session(profile.username);
    message('Simulated profile check passed.');
  }
}

async function enter(account, create) {
  if (create) await api('/register', account);
  const result = await api('/login', account);
  token = result.token;
  deadline = Date.now() + result.expiresIn * 1000;
  session(account.username);
  tick();
  await checkProfile();
}

byId('register').onclick = () => mode(true);
byId('login').onclick = () => mode(false);
byId('auth').onsubmit = event => {
  event.preventDefault();
  const account = { username: user.value, password: password.value };
  password.value = '';
  run(() => enter(account, registering));
};
byId('demo').onclick = () => {
  user.value = password.value = '';
  run(() => enter({ username: 'demo_' + crypto.randomUUID().slice(0, 8), password: crypto.randomUUID() }, true));
};
byId('check').onclick = () => run(checkProfile);
byId('logout').onclick = () => run(async () => {
  await api('/logout');
  session(null);
  message('Signed out. Demo session cleared.');
});
byId('clear').onclick = () => {
  history.replaceChildren();
  byId('empty').hidden = false;
  byId('clear').disabled = true;
};
