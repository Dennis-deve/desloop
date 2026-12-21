// Availability drill: three API copies, a small stand-in load balancer, steady traffic, then we stop copies on purpose.
// It proves what the API does (drain, readiness, restart safety). It does not test Caddy or Kubernetes themselves.
//
//   npm run build -w @desloop/api
//   DATABASE_URL=postgres://... node deploy/drill/ha-drill.mjs
import { spawn } from 'node:child_process';
import { createServer, request } from 'node:http';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const dbUrl = process.env.DATABASE_URL;
if (!dbUrl) { console.error('Set DATABASE_URL'); process.exit(2); }
const ports = [3201, 3202, 3203];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (c, m) => { if (!c) { console.error('FAIL:', m); cleanup(); process.exit(1); } console.log('ok  ', m); };

const procs = new Map();
const exits = new Map();
function startApi(port) {
  const p = spawn('node', ['dist/main.js'], {
    cwd: path.join(root, 'apps/api'),
    env: { ...process.env, PORT: String(port), DATABASE_URL: dbUrl, JWT_SECRET: 'drill-secret-drill-secret-drill-secret-1', AUTO_MIGRATE: 'true', THROTTLE_DISABLED: 'true', DRAIN_MS: '2500' },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  procs.set(port, p);
  p.on('exit', (code, sig) => exits.set(port, { code, sig }));
}
function cleanup() { for (const p of procs.values()) p.kill('SIGKILL'); lb.close(); }

const get = (port, p, headers = {}) => new Promise((resolve, reject) => {
  const r = request({ host: '127.0.0.1', port, path: p, method: 'GET', headers, timeout: 4000 }, (res) => {
    let b = ''; res.on('data', (c) => (b += c)); res.on('end', () => resolve({ status: res.statusCode, body: b }));
  });
  r.on('error', reject); r.on('timeout', () => r.destroy(new Error('timeout'))); r.end();
});

// Stand-in balancer: only sends to copies whose /health/ready answers 200, retries another copy on a connection error.
const ready = new Map(ports.map((p) => [p, false]));
async function poll() { for (const port of ports) ready.set(port, await get(port, '/health/ready').then((r) => r.status === 200, () => false)); }
const pollTimer = setInterval(poll, 300);
let rr = 0;
const lb = createServer(async (req, res) => {
  const pool = ports.filter((p) => ready.get(p));
  for (let i = 0; i < pool.length + 1; i++) {
    const port = pool[(rr++) % Math.max(pool.length, 1)];
    if (!port) break;
    try {
      const r = await get(port, req.url, { authorization: req.headers.authorization ?? '' });
      res.writeHead(r.status).end(r.body); return;
    } catch { ready.set(port, false); }
  }
  res.writeHead(503).end('no healthy copy');
}).listen(3299);

ports.forEach(startApi);
for (let i = 0; i < 60 && !ports.every((p) => ready.get(p)); i++) await sleep(500);
check(ports.every((p) => ready.get(p)), 'all three copies started together (migrations did not clash) and are ready');

// A token from a plain copy (registration is not a GET, so go direct).
const reg = await fetch(`http://127.0.0.1:${ports[0]}/auth/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: `drill${Date.now()}@example.com`, password: 'correct-horse-battery', displayName: 'Drill', role: 'parent' }) });
const token = (await reg.json()).accessToken;
check(!!token, 'signed in');

let ok = 0, failed = 0;
const failures = [];
let running = true;
const clients = Array.from({ length: 6 }, async () => {
  while (running) {
    try {
      const r = await get(3299, '/health', {}); const c = await get(3299, '/content/catalog', { authorization: `Bearer ${token}` });
      if (r.status === 200 && c.status === 200) ok++; else { failed++; failures.push(`${r.status}/${c.status}`); }
    } catch (e) { failed++; failures.push(e.message); }
    await sleep(20);
  }
});

await sleep(1500);
console.log('--- stopping copy 1 politely (SIGTERM, like a deploy)');
procs.get(ports[0]).kill('SIGTERM');
await sleep(600);
const during = await get(ports[0], '/health/ready').catch(() => ({ status: 0 }));
check(during.status === 503 || during.status === 0, 'the draining copy told the balancer to stop sending traffic');
await sleep(4500);
check(exits.get(ports[0])?.code === 0, 'the draining copy finished and exited cleanly (code 0)');

console.log('--- crashing copy 2 (SIGKILL, no warning)');
procs.get(ports[1]).kill('SIGKILL');
await sleep(2500);

console.log('--- bringing copy 1 back (like a rolling restart)');
startApi(ports[0]);
for (let i = 0; i < 40 && !ready.get(ports[0]); i++) await sleep(500);
check(ready.get(ports[0]), 'the restarted copy rejoined');
await sleep(1500);

running = false; await Promise.all(clients);
clearInterval(pollTimer);
console.log(`requests ok: ${ok}, failed: ${failed}`, failures.slice(0, 5));
check(ok > 100, 'traffic flowed the whole time');
check(failed === 0, 'zero failed requests through a deploy-style stop, a crash and a restart');
cleanup();
console.log('DRILL PASSED');
process.exit(0);
