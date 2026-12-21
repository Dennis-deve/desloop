// Builds the download page into ./dist from site.json. No dependencies. Run: node build.mjs
import { mkdirSync, readFileSync, writeFileSync, copyFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const cfg = JSON.parse(readFileSync(join(here, 'site.json'), 'utf8'));
const out = join(here, 'dist');

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fail = (m) => { console.error(`\nsite.json problem: ${m}\n`); process.exit(1); };

for (const k of ['productName', 'version', 'fileName', 'platform']) if (!cfg[k]) fail(`"${k}" is required`);
if (cfg.downloadUrl) {
  let u;
  try { u = new URL(cfg.downloadUrl); } catch { fail('"downloadUrl" is not a valid address'); }
  if (u.protocol !== 'https:') fail('"downloadUrl" must start with https://');
}
if (cfg.sha256 && !/^[a-fA-F0-9]{64}$/.test(cfg.sha256)) fail('"sha256" must be 64 hexadecimal characters');

const ready = !!cfg.downloadUrl;
if (!ready) console.warn('Warning: downloadUrl is empty, so the page will say the download is coming soon.');

const list = (items) => (items?.length ? `<ul>${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>` : '');
const size = cfg.sizeMB ? ` · ${esc(cfg.sizeMB)} MB` : '';

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Download ${esc(cfg.productName)}</title>
<meta name="description" content="${esc(cfg.tagline)}">
<style>
:root{--bg:#0f172a;--card:#1e293b;--text:#e2e8f0;--muted:#94a3b8;--accent:#22d3ee;--on-accent:#0f172a;--line:#334155}
@media (prefers-color-scheme: light){:root{--bg:#f8fafc;--card:#fff;--text:#0f172a;--muted:#475569;--accent:#0e7490;--on-accent:#fff;--line:#cbd5e1}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font:16px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:680px;margin:0 auto;padding:40px 16px 64px}
h1{font-size:clamp(1.8rem,5vw,2.6rem);line-height:1.15;margin:0 0 8px}
h2{font-size:1.15rem;margin:32px 0 8px}
p,li{color:var(--text)} .muted{color:var(--muted)}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:20px;margin-top:24px}
.btn{display:inline-block;background:var(--accent);color:var(--on-accent);font-weight:700;text-decoration:none;padding:14px 22px;border-radius:10px;font-size:1.05rem}
.btn:focus-visible{outline:3px solid var(--text);outline-offset:2px}
.btn[aria-disabled=true]{opacity:.55;cursor:not-allowed}
code{background:var(--bg);border:1px solid var(--line);border-radius:6px;padding:2px 6px;word-break:break-all;font-size:.9em}
.hash{display:block;padding:10px;margin-top:6px}
ul{padding-left:20px;margin:6px 0} footer{margin-top:40px;font-size:.9rem}
a{color:var(--accent)}
</style>
</head>
<body>
<main>
  <h1>${esc(cfg.productName)}</h1>
  <p class="muted">${esc(cfg.tagline)}</p>

  <div class="card">
    ${ready
      ? `<a class="btn" href="${esc(cfg.downloadUrl)}" download rel="noopener" data-testid="download">Download for Windows</a>`
      : `<a class="btn" aria-disabled="true" role="link" data-testid="download">Download coming soon</a>`}
    <p class="muted" style="margin:12px 0 0">Version ${esc(cfg.version)} · ${esc(cfg.platform)}${size}${cfg.releaseDate ? ` · Released ${esc(cfg.releaseDate)}` : ''}</p>
  </div>

  ${cfg.unsigned ? `<h2>If Windows shows a warning</h2>
  <p>This installer is new, so Windows SmartScreen may say it "protected your PC". If you downloaded it from this page, choose <strong>More info</strong>, then <strong>Run anyway</strong>.</p>` : ''}

  <h2>What you need</h2>${list(cfg.requirements)}
  <h2>What is new</h2>${list(cfg.changes)}

  ${cfg.sha256 ? `<h2>Check your download (optional)</h2>
  <p>After downloading, you can confirm the file is exactly the one we published. In Command Prompt, run:</p>
  <code class="hash">certutil -hashfile ${esc(cfg.fileName)} SHA256</code>
  <p>The result should match:</p>
  <code class="hash" data-testid="sha">${esc(cfg.sha256.toLowerCase())}</code>` : ''}

  <footer class="muted">
    ${cfg.supportEmail ? `Need help? <a href="mailto:${esc(cfg.supportEmail)}">${esc(cfg.supportEmail)}</a><br>` : ''}
    © ${new Date().getFullYear()} ${esc(cfg.company || cfg.productName)}
  </footer>
</main>
</body>
</html>
`;

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'index.html'), html);
if (existsSync(join(here, '_headers'))) copyFileSync(join(here, '_headers'), join(out, '_headers'));
console.log(`Built dist/index.html for ${cfg.productName} ${cfg.version}${ready ? '' : ' (download not set yet)'}`);
