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
    response = await fetch(path, { method, headers, body: JSON.stringify(account) });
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
    message('Profile verified by the API.');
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
  message('Signed out. The server revoked this session.');
});
byId('clear').onclick = () => {
  history.replaceChildren();
  byId('empty').hidden = false;
  byId('clear').disabled = true;
};
