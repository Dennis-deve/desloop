"""Builds the three flyers (HTML and PNG images) with a QR code each.  Usage: python3 build.py https://your-site.example
Needs: pip install qrcode, and Playwright's Chromium (npx playwright install chromium) for the images."""
import base64, io, subprocess, sys, pathlib
import qrcode, qrcode.image.svg

SITE = (sys.argv[1] if len(sys.argv) > 1 else 'https://desloop-web.onrender.com').rstrip('/')
HERE = pathlib.Path(__file__).parent
LOGO = HERE.parent.parent.parent / 'apps/web/public/icon-512.png'

def qr(url):
    img = qrcode.make(url, box_size=10, border=1)
    b = io.BytesIO(); img.save(b, format='PNG'); return 'data:image/png;base64,' + base64.b64encode(b.getvalue()).decode()

logo = 'data:image/png;base64,' + base64.b64encode(LOGO.read_bytes()).decode()
CSS = """
@page { size: A4; margin: 0 }
* { box-sizing: border-box } body { margin: 0; font-family: 'Segoe UI', system-ui, Arial, sans-serif; color: #0f172a }
.page { width: 210mm; height: 297mm; position: relative; overflow: hidden; background: #fff }
.top { background: linear-gradient(135deg, %(a)s, %(b)s); color: #fff; padding: 14mm 18mm 12mm; border-bottom-left-radius: 30mm }
.brand { display: flex; align-items: center; gap: 10px; font-weight: 800; font-size: 20pt } .brand img { width: 16mm; height: 16mm; border-radius: 4mm }
.eyebrow { margin-top: 7mm; letter-spacing: .14em; text-transform: uppercase; font-size: 11pt; font-weight: 700; opacity: .9 }
h1 { font-size: 36pt; line-height: 1.05; margin: 3mm 0 4mm } .lead { font-size: 13.5pt; line-height: 1.45; max-width: 150mm; opacity: .95 }
.body { padding: 8mm 18mm 0 } .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6mm }
.card { border: 1.5px solid #e2e8f0; border-radius: 5mm; padding: 5mm 6mm } .card h3 { margin: 0 0 2mm; font-size: 14pt; color: %(a)s } .card p { margin: 0; font-size: 11.5pt; line-height: 1.4 }
.list { margin: 5mm 0 0; padding: 0; list-style: none; font-size: 12pt; line-height: 1.5 } .list li:before { content: '✔  '; color: %(a)s; font-weight: 800 }
.cta { position: absolute; left: 0; right: 0; bottom: 0; background: #0f172a; color: #fff; padding: 8mm 18mm; display: flex; gap: 10mm; align-items: center }
.cta img { width: 34mm; height: 34mm; background: #fff; padding: 2mm; border-radius: 3mm } .cta h2 { margin: 0 0 2mm; font-size: 20pt } .cta p { margin: 0 0 1.5mm; font-size: 12pt; line-height: 1.4 } .cta .url { font-size: 14pt; font-weight: 800; color: #a5b4fc }
.small { font-size: 8.5pt; opacity: .75; margin-top: 3mm }
"""
def page(a, b, eyebrow, title, lead, body, cta_h, cta_p, url, small):
    return f"""<!doctype html><html><head><meta charset="utf-8"><title>{title}</title><style>{CSS % dict(a=a, b=b)}</style></head><body><div class="page">
<div class="top"><div class="brand"><img src="{logo}" alt=""> desloop ACADEMY</div><div class="eyebrow">{eyebrow}</div><h1>{title}</h1><p class="lead">{lead}</p></div>
<div class="body">{body}</div>
<div class="cta"><img src="{qr(url)}" alt="QR code"><div><h2>{cta_h}</h2><p>{cta_p}</p><p class="url">{url.replace('https://','')}</p><p class="small">{small}</p></div></div></div></body></html>"""

FLYERS = {
 'flyer-1-waitlist': page('#4f46e5', '#7c3aed', 'Launching soon', 'Learn tech. Build real things.',
   'Coding, websites, games, robots and AI for ages 7 to adult. Made for Africa: it works on a phone, on a slow connection and with no internet at all.',
   '<div class="grid"><div class="card"><h3>🧒 Children 7 to 12</h3><p>Playful lessons and a friendly AI mentor. A parent is always in charge.</p></div><div class="card"><h3>🧑🏾‍🎓 Teens 13 to 17</h3><p>Real projects for your portfolio, competitions and certificates.</p></div><div class="card"><h3>🧑🏾 Adults</h3><p>Study at your own pace and build skills for work or a business.</p></div><div class="card"><h3>🏫 Schools</h3><p>Classrooms, progress for teachers and pupil accounts in bulk.</p></div></div><ul class="list"><li>The first course is free</li><li>A safe space: no private messages to children</li><li>Learn offline and keep your streak</li><li>Real-life examples for everything you learn</li></ul>',
   'Scan to join the launch list', 'Be first in. We will email your invitation before launch day.', SITE + '/waitlist', 'desloop Academy, a product of Destech Solutions. We only use your details to contact you about desloop.'),
 'flyer-2-join-the-team': page('#0f766e', '#4f46e5', 'We are hiring founders', 'Help us build desloop.',
   'We are looking for about three people to join the founding team and run business development, school and community partnerships, and promotion. You will own a share of the company.',
   '<div class="grid"><div class="card"><h3>🤝 Business development</h3><p>Open doors with schools, churches, businesses and partners.</p></div><div class="card"><h3>📣 Promotion</h3><p>Grow the community online and on the ground.</p></div><div class="card"><h3>🏫 Schools and communities</h3><p>Bring desloop into classrooms and learning centres.</p></div><div class="card"><h3>⚙️ Operations</h3><p>Help us run a calm, reliable, safe platform.</p></div></div><ul class="list"><li>About 10 hours a week to start</li><li>Shares in the company, agreed in writing and earned over time</li><li>A real say in what we build</li><li>Pay as soon as the company can afford it</li></ul>',
   'Scan to apply', 'Takes five minutes. We reply to every application, whatever the answer.', SITE + '/join-team', 'Nothing here is a promise of pay or shares until an agreement has been signed by you and the company.'),
 'flyer-3-partners-and-promoters': page('#b45309', '#db2777', 'Partners and promoters', 'Take desloop to your community.',
   'Teachers, school owners, church and youth leaders and organisations: tell us about your community and we will talk. Promoters can earn a small amount each month for the people they bring in.',
   '<div class="grid"><div class="card"><h3>🏫 Schools</h3><p>Pilot desloop with a class or the whole school.</p></div><div class="card"><h3>⛪ Communities</h3><p>Youth groups, clubs and learning centres.</p></div><div class="card"><h3>🧑🏾‍🏫 Teachers</h3><p>Earn by sharing a platform you believe in.</p></div><div class="card"><h3>🤝 Organisations</h3><p>Partner with us to bring tech skills to more children.</p></div></div><ul class="list"><li>Tell us about you; we reply personally</li><li>Clear referral terms, no tricks</li><li>Tools and training to help you promote</li></ul>',
   'Scan to get in touch', 'Tell us a little and we will reply by email.', SITE + '/invest', 'This is not an offer of shares or a request for money.'),
}
for name, html in FLYERS.items():
    (HERE / f'{name}.html').write_text(html, encoding='utf-8')
    subprocess.run(['node', '-e', f"""
const {{ chromium }} = require('playwright');
(async () => {{ const b = await chromium.launch(); const p = await b.newPage({{ viewport: {{ width: 794, height: 1123 }}, deviceScaleFactor: 3 }}); await p.goto('file://{HERE}/{name}.html'); await p.screenshot({{ path: '{HERE}/{name}.png' }}); await b.close(); }})();"""], check=True, cwd='/home/claude/desloop/apps/web')
    print('made', name)
