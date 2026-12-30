import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const b = await chromium.launch();
const run = async (reduced) => {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  const p = await ctx.newPage();
  await p.goto('http://localhost:3000/', { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(250);
  const early = await p.evaluate(() => { const h = document.querySelector('h1'); const s = getComputedStyle(h); return { op: +s.opacity, tagged: h.dataset.rv }; });
  if (!reduced) await p.screenshot({ path: '/tmp/motion-early.png' });
  await p.waitForTimeout(2500);
  const late = await p.evaluate(() => ({ op: +getComputedStyle(document.querySelector('h1')).opacity, hidden: [...document.querySelectorAll('[data-rv]')].filter((e) => getComputedStyle(e).opacity === '0' && e.getBoundingClientRect().top < innerHeight).length }));
  if (!reduced) await p.screenshot({ path: '/tmp/motion-late.png' });
  // scroll down: below-the-fold text appears
  await p.evaluate(() => scrollTo(0, 1400)); await p.waitForTimeout(1500);
  const below = await p.evaluate(() => { const els = [...document.querySelectorAll('h2')].filter((e) => { const r = e.getBoundingClientRect(); return r.top > 0 && r.top < innerHeight; }); return els.map((e) => +getComputedStyle(e).opacity); });
  console.log(reduced ? 'reduced' : 'normal', JSON.stringify({ early, late, below }));
  await ctx.close();
};
await run(false); await run(true); await b.close();
