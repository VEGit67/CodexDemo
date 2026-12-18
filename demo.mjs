import { randomUUID } from 'node:crypto';

async function request(method, path, body, token) {
  const response = await fetch('http://127.0.0.1:3000' + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token && { Authorization: 'Bearer ' + token })
    },
    body: JSON.stringify(body)
  });
  const data = response.status === 204 ? {} : await response.json();
  console.log(method, path, response.status, data.username ?? data.error ?? '');
  if (!response.ok && !(path === '/me' && response.status === 401))
    throw new Error(data.error);
  return data;
}

const account = { username: 'demo_' + randomUUID().slice(0, 8), password: randomUUID() };
await request('POST', '/register', account);
const { token } = await request('POST', '/login', account);
await request('GET', '/me', undefined, token);
await request('POST', '/logout', undefined, token);
await request('GET', '/me', undefined, token);
