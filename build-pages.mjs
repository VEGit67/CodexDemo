import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const read = path => readFileSync(path, 'utf8');
const ttl = Number(read('server.mjs').match(/const ttl = (\d+);/)?.[1]);
if (!ttl) throw new Error('Expected a positive session duration in server.mjs');
mkdirSync('docs', { recursive: true });
const html = read('web/index.html')
  .replace('<title>', `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; connect-src 'none'; form-action 'none'; base-uri 'none'">\n<title>`)
  .replace('/app.js', './app.js').replace('/style.css', './style.css')
  .replace('Try a session and watch each API request as it happens.', 'Browser simulation only. Use made-up credentials. Reloading clears all accounts.')
  .replace('API activity', 'Simulated API activity')
  .replace('Passwords and tokens stay out of this log.', 'All requests are simulated in this tab.');
const app = read('web/app.js')
  .replace('await fetch(path, { method, headers, body: JSON.stringify(account) })', 'await simulate(path, account, token)')
  .replace('Profile verified by the API.', 'Simulated profile check passed.')
  .replace('The server revoked this session.', 'Demo session cleared.');
if (app.includes('fetch(')) throw new Error('Unexpected network call');
writeFileSync('docs/index.html', html);
writeFileSync('docs/style.css', read('web/style.css'));
writeFileSync('docs/app.js', 'const lifetime = ' + ttl + ';\n' + read('simulate.js') + '\n' + app);
