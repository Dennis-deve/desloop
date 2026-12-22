#!/usr/bin/env node
// A quick, read-only check of a running deployment. Usage:
//   node scripts/smoke.mjs <web-url> <api-url> [ai-url]
// Example: node scripts/smoke.mjs https://desloop-web.onrender.com https://desloop-api.onrender.com https://desloop-ai.onrender.com
// Render's free instances sleep, so each request waits up to 90 seconds for a cold start.
const [web, api, ai] = process.argv.slice(2).map((u) => u?.replace(/\/$/, ''));
if (!web || !api) { console.error('Usage: node scripts/smoke.mjs <web-url> <api-url> [ai-url]'); process.exit(2); }
let failed = 0;
const get = (url, init) => fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(90_000), ...init });
async function check(name, fn) {
  try { const msg = await fn(); console.log(`ok    ${name}${msg ? ` (${msg})` : ''}`); }
  catch (e) { failed++; console.log(`FAIL  ${name}: ${e.message}`); }
}
const must = (c, m) => { if (!c) throw new Error(m); };

await check('web home loads', async () => { const r = await get(web); must(r.status === 200, `status ${r.status}`); const t = await r.text(); must(/desloop/i.test(t), 'no desloop text'); });
await check('web sends a Content-Security-Policy', async () => { const r = await get(web); must(r.headers.get('content-security-policy'), 'missing'); });
await check('signed-in pages are noindex', async () => { const r = await get(`${web}/learn`); must((r.headers.get('x-robots-tag') ?? '').includes('noindex'), 'no noindex header'); });
await check('robots.txt and sitemap exist', async () => { for (const p of ['/robots.txt', '/sitemap.xml']) { const r = await get(web + p); must(r.status === 200, `${p} ${r.status}`); } });
await check('public guides load', async () => { const r = await get(`${web}/guides`); must(r.status === 200, `status ${r.status}`); });
await check('api is healthy', async () => { const r = await get(`${api}/health`); must(r.status === 200, `status ${r.status}`); });
await check('api sends no-store and security headers', async () => { const r = await get(`${api}/health`); must((r.headers.get('cache-control') ?? '').includes('no-store'), 'cache-control'); must(r.headers.get('x-content-type-options') === 'nosniff', 'nosniff'); });
await check('api refuses signed-out access to private data', async () => { const r = await get(`${api}/projects`); must(r.status === 401, `status ${r.status}`); });
await check('api blocks an unknown showcase link', async () => { const r = await get(`${api}/projects/showcase/${'a'.repeat(24)}`); must(r.status === 404, `status ${r.status}`); });
if (ai) {
  await check('ai service is healthy', async () => { const r = await get(`${ai}/health`); must(r.status === 200, `status ${r.status}`); const j = await r.json(); must(j.providers?.length > 0, 'no learner model is set (AI_PRIMARY_*): children get built-in hints only'); return `learner: ${j.providers.join(', ')}; studio: ${(j.studio_providers ?? []).join(', ')}`; });
  await check('ai service refuses calls without the service key', async () => { const r = await get(`${ai}/studio/prompt`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }); must([401, 403, 422].includes(r.status) && r.status !== 200, `status ${r.status}`); });
}
console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
process.exit(failed ? 1 : 0);
