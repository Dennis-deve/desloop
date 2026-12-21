/** Web Builder helpers. A site is three small files; the builder adds the page frame so beginners can focus on the parts. */
export const SITE_FILES = ['index.html', 'style.css', 'script.js'] as const;
export type SiteFile = (typeof SITE_FILES)[number];
export type SiteFiles = Record<SiteFile, string>;

export const isSite = (files: Record<string, string>) => 'style.css' in files && 'script.js' in files && 'index.html' in files;
/** Games are sites with a marker file, so one editor and one sync format serve both studios. */
export const KIND_FILE = '.kind';
export const kindOf = (files: Record<string, string>): 'web' | 'game' => (files[KIND_FILE] === 'game' ? 'game' : 'web');

export interface Template { key: string; name: string; emoji: string; blurb: string; files: SiteFiles }

export const TEMPLATES: Template[] = [
  {
    key: 'about', name: 'About me', emoji: '🙋', blurb: 'A page about you, with a button that says hello.',
    files: {
      'index.html': '<h1>Hi, I am Ama!</h1>\n<p>I live in Accra and I love football and coding.</p>\n<button id="hello">Say hello</button>\n<p id="message"></p>\n',
      'style.css': 'body {\n  font-family: system-ui, sans-serif;\n  background: #fff7e6;\n  text-align: center;\n  padding: 24px;\n}\nh1 { color: #6c4cf1; }\nbutton {\n  font-size: 1.1rem;\n  padding: 10px 20px;\n  border: 0;\n  border-radius: 999px;\n  background: #6c4cf1;\n  color: white;\n}\n',
      'script.js': "document.getElementById('hello').addEventListener('click', () => {\n  document.getElementById('message').textContent = 'Akwaaba! Welcome to my page.';\n});\n",
    },
  },
  {
    key: 'change', name: 'Change calculator', emoji: '🧮', blurb: 'Type what the customer paid and the price. See the change.',
    files: {
      'index.html': '<h1>Change calculator</h1>\n<label>Customer paid (GH₵) <input id="paid" type="number" value="20"></label>\n<label>Price (GH₵) <input id="price" type="number" value="13"></label>\n<button id="go">Work out the change</button>\n<h2 id="result"></h2>\n',
      'style.css': 'body { font-family: system-ui, sans-serif; padding: 20px; background: #eefaf3; }\nlabel { display: block; margin: 12px 0; }\ninput { font-size: 1.1rem; padding: 8px; width: 140px; }\nbutton { font-size: 1.1rem; padding: 10px 18px; border: 0; border-radius: 12px; background: #1f9d63; color: white; }\n#result { color: #1f9d63; }\n',
      'script.js': "document.getElementById('go').addEventListener('click', () => {\n  const paid = Number(document.getElementById('paid').value);\n  const price = Number(document.getElementById('price').value);\n  const change = paid - price;\n  document.getElementById('result').textContent =\n    change >= 0 ? 'Change: GH₵ ' + change : 'Not enough money. Short by GH₵ ' + (-change);\n});\n",
    },
  },
  {
    key: 'shop', name: 'My little shop', emoji: '🛍️', blurb: 'A shop page with products you can change.',
    files: {
      'index.html': '<h1>Auntie Efua\'s Shop</h1>\n<div class="shelf">\n  <div class="item"><h2>🥭 Mangoes</h2><p>GH₵ 5 each</p></div>\n  <div class="item"><h2>🍞 Bread</h2><p>GH₵ 8 a loaf</p></div>\n  <div class="item"><h2>💧 Water</h2><p>GH₵ 3 a bottle</p></div>\n</div>\n',
      'style.css': 'body { font-family: system-ui, sans-serif; background: #fff1e8; padding: 16px; text-align: center; }\nh1 { color: #ff6b4a; }\n.shelf { display: flex; flex-wrap: wrap; gap: 12px; justify-content: center; }\n.item { background: white; border-radius: 16px; padding: 12px 20px; box-shadow: 0 4px 10px rgba(0,0,0,.1); }\n',
      'script.js': "// Add a little magic: click a product to see a message.\ndocument.querySelectorAll('.item').forEach((item) => {\n  item.addEventListener('click', () => alert('Added to your basket!'));\n});\n",
    },
  },
];

export const GAME_TEMPLATES: Template[] = [
  {
    key: 'mangoes', name: 'Catch the mangoes', emoji: '🥭', blurb: 'Move the basket and catch falling mangoes. Click the game first, then use the arrow keys or the buttons.',
    files: {
      'index.html': '<canvas id="game" width="320" height="400"></canvas>\n<div class="pad"><button id="l">◀</button><button id="r">▶</button></div>\n<p>Score: <b id="score">0</b></p>\n',
      'style.css': 'body { margin: 0; text-align: center; font-family: system-ui, sans-serif; background: #e8f6ff; }\ncanvas { background: #bfe8ff; border-radius: 12px; margin-top: 8px; max-width: 100%; }\n.pad button { font-size: 1.4rem; width: 90px; height: 50px; margin: 6px; border: 0; border-radius: 14px; background: #6c4cf1; color: white; }\n',
      'script.js': "// Change these numbers to change the game!\nconst BASKET_SPEED = 6;\nconst FALL_SPEED = 2.5;\nconst BASKET_WIDTH = 70;\n\nconst canvas = document.getElementById('game');\nconst ctx = canvas.getContext('2d');\nlet basketX = 125, score = 0, dir = 0;\nlet mango = { x: 150, y: 0 };\n\naddEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') dir = -1; if (e.key === 'ArrowRight') dir = 1; });\naddEventListener('keyup', () => (dir = 0));\nfor (const [id, d] of [['l', -1], ['r', 1]]) {\n  const b = document.getElementById(id);\n  b.addEventListener('pointerdown', () => (dir = d));\n  b.addEventListener('pointerup', () => (dir = 0));\n}\n\nfunction frame() {\n  basketX = Math.max(0, Math.min(canvas.width - BASKET_WIDTH, basketX + dir * BASKET_SPEED));\n  mango.y += FALL_SPEED;\n  if (mango.y > canvas.height - 40 && mango.x > basketX - 10 && mango.x < basketX + BASKET_WIDTH) {\n    score++;\n    document.getElementById('score').textContent = score;\n    mango = { x: Math.random() * 290 + 15, y: 0 };\n  }\n  if (mango.y > canvas.height) mango = { x: Math.random() * 290 + 15, y: 0 };\n  ctx.clearRect(0, 0, canvas.width, canvas.height);\n  ctx.font = '30px serif';\n  ctx.fillText('🥭', mango.x, mango.y);\n  ctx.fillStyle = '#a0522d';\n  ctx.fillRect(basketX, canvas.height - 30, BASKET_WIDTH, 22);\n  requestAnimationFrame(frame);\n}\nframe();\n",
    },
  },
  {
    key: 'targets', name: 'Tap the targets', emoji: '🎯', blurb: 'Tap the targets before time runs out.',
    files: {
      'index.html': '<h2>🎯 Tap the targets!</h2>\n<p>Score: <b id="score">0</b> · Time: <b id="time">20</b></p>\n<div id="arena"><button id="target">🎯</button></div>\n',
      'style.css': 'body { text-align: center; font-family: system-ui, sans-serif; background: #fff1e8; }\n#arena { position: relative; width: 300px; height: 300px; margin: 0 auto; background: white; border-radius: 16px; box-shadow: 0 4px 12px rgba(0,0,0,.15); }\n#target { position: absolute; font-size: 2rem; border: 0; background: none; cursor: pointer; }\n',
      'script.js': "// Change TIME_LIMIT to make the game easier or harder!\nconst TIME_LIMIT = 20;\nlet score = 0, time = TIME_LIMIT;\nconst target = document.getElementById('target');\n\nfunction move() {\n  target.style.left = Math.random() * 250 + 'px';\n  target.style.top = Math.random() * 250 + 'px';\n}\ntarget.addEventListener('click', () => {\n  if (time <= 0) return;\n  score++;\n  document.getElementById('score').textContent = score;\n  move();\n});\nmove();\n\nconst timer = setInterval(() => {\n  time--;\n  document.getElementById('time').textContent = time;\n  if (time <= 0) { clearInterval(timer); target.textContent = '🏁'; }\n}, 1000);\n",
    },
  },
];

const esc = (s: string, tag: string) => s.replace(new RegExp(`</${tag}`, 'gi'), `<\\/${tag}`);

/** The whole page for the preview or for download. Learner code can never close our wrapper tags early. */
export function buildSiteDoc(f: SiteFiles, opts: { reportErrors?: boolean } = {}): string {
  const reporter = opts.reportErrors
    ? `<script>const send=(t)=>parent.postMessage({desloop:true,t:String(t)},'*');console.log=(...a)=>send(a.join(' '));console.error=(...a)=>send('Error: '+a.join(' '));addEventListener('error',e=>send('Error: '+e.message));</script>`
    : '';
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>My site</title><style>${esc(f['style.css'], 'style')}</style></head><body>${f['index.html']}${reporter}<script>${esc(f['script.js'], 'script')}</script></body></html>`;
}
