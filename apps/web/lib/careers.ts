/** Careers: a CV and portfolio builder plus interview practice. Pure and testable. Nothing here leaves the device unless the learner downloads it. */
export interface Cv { name: string; headline: string; about: string; skills: string[]; projects: { title: string; what: string }[]; school: string; interests: string; /** Adults only. */ contact: string; experience: { role: string; where: string; what: string }[] }
export const CV_FILE = 'cv.json';
export const isCv = (files: Record<string, string>) => CV_FILE in files;
export const EMPTY_CV: Cv = { name: '', headline: '', about: '', skills: [], projects: [], school: '', interests: '', contact: '', experience: [] };

const s = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
/** Anything (even a damaged file) becomes a safe CV. */
export function parseCv(raw: unknown): Cv {
  let o: any = raw;
  if (typeof raw === 'string') { try { o = JSON.parse(raw); } catch { o = {}; } }
  return {
    contact: s(o?.contact, 120),
    experience: Array.isArray(o?.experience) ? o.experience.map((x: any) => ({ role: s(x?.role, 60), where: s(x?.where, 60), what: s(x?.what, 300) })).filter((x: { role: string }) => x.role).slice(0, 8) : [],
    name: s(o?.name, 60), headline: s(o?.headline, 90), about: s(o?.about, 600), school: s(o?.school, 90), interests: s(o?.interests, 200),
    skills: Array.isArray(o?.skills) ? o.skills.map((x: unknown) => s(x, 40)).filter(Boolean).slice(0, 15) : [],
    projects: Array.isArray(o?.projects) ? o.projects.map((p: any) => ({ title: s(p?.title, 60), what: s(p?.what, 300) })).filter((p: { title: string }) => p.title).slice(0, 8) : [],
  };
}

const esc = (t: string) => t.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/** A tidy, printable page. Every piece of text is escaped. */
export function toHtml(cv: Cv): string {
  const list = cv.skills.length ? `<h2>Skills</h2><p>${cv.skills.map(esc).join(' · ')}</p>` : '';
  const proj = cv.projects.length ? `<h2>Projects</h2>${cv.projects.map((p) => `<h3>${esc(p.title)}</h3><p>${esc(p.what)}</p>`).join('')}` : '';
  const exp = cv.experience.length ? `<h2>Experience</h2>${cv.experience.map((x) => `<h3>${esc(x.role)}${x.where ? ` · ${esc(x.where)}` : ''}</h3><p>${esc(x.what)}</p>`).join('')}` : '';
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(cv.name || 'My portfolio')}</title><style>body{font-family:Arial,sans-serif;max-width:700px;margin:32px auto;padding:0 16px;color:#111}h1{margin-bottom:0}h2{border-bottom:2px solid #3b82f6;padding-bottom:4px;margin-top:28px}.sub{color:#444;margin-top:4px}</style></head><body><h1>${esc(cv.name || 'Your name')}</h1><p class="sub">${esc(cv.headline)}</p>${cv.contact ? `<p class="sub">${esc(cv.contact)}</p>` : ''}${cv.about ? `<p>${esc(cv.about)}</p>` : ''}${list}${exp}${proj}${cv.school ? `<h2>School</h2><p>${esc(cv.school)}</p>` : ''}${cv.interests ? `<h2>Interests</h2><p>${esc(cv.interests)}</p>` : ''}</body></html>`;
}

export interface Tip { level: 'privacy' | 'tip'; text: string }
/** Friendly advice. Privacy warnings come first: a young person's CV should not carry contact or home details. */
export function review(cv: Cv, opts: { adult?: boolean } = {}): Tip[] {
  const all = [cv.name, cv.headline, cv.about, cv.school, cv.interests, ...cv.skills, ...cv.projects.flatMap((p) => [p.title, p.what])].join('\n');
  const tips: Tip[] = [];
  if (opts.adult) {
    if (!cv.contact.trim()) tips.push({ level: 'tip', text: 'Add a way for people to reach you (an email or a phone number) if you plan to send this to employers.' });
    if (cv.experience.length < 1) tips.push({ level: 'tip', text: 'Add your work or volunteering experience. Say what you achieved, with numbers where you can (for example, "served 40 customers a day").' });
    if (cv.experience.some((x) => x.what.trim().length < 30)) tips.push({ level: 'tip', text: 'Describe what you did and what changed because of you, not just your job title.' });
  }
  if (!opts.adult && /[\w.+-]+@[\w-]+\.[\w.]+/.test(all)) tips.push({ level: 'privacy', text: 'There is an email address in your CV. Do not put contact details on something you share widely. Let a trusted adult handle contact.' });
  if (!opts.adult && /\+?\d[\d\s().-]{7,}\d/.test(all)) tips.push({ level: 'privacy', text: 'There looks like a phone number in your CV. Take it out and ask a trusted adult before sharing contact details.' });
  if (!opts.adult && /\b(street|road|avenue|house no|p\.?o\.? box|digital address|gps)\b/i.test(all)) tips.push({ level: 'privacy', text: 'There looks like a home address. Never put where you live on a CV.' });
  if (!cv.name.trim()) tips.push({ level: 'tip', text: 'Add your name (a first name is fine) at the top.' });
  if (cv.about.trim().length < 40) tips.push({ level: 'tip', text: 'Write two or three sentences about you: what you enjoy building and what you want to learn next.' });
  if (cv.skills.length < 3) tips.push({ level: 'tip', text: 'List at least three skills, such as Python, drawing, teamwork or explaining things.' });
  if (cv.projects.length < 1) tips.push({ level: 'tip', text: 'Add a project you made. Show what you built, not just what you know.' });
  if (cv.projects.some((p) => p.what.trim().length < 30)) tips.push({ level: 'tip', text: 'Say more about each project: what it does and what you learned.' });
  return tips;
}

export const INTERVIEW: { q: string; tip: string }[] = [
  { q: 'Tell me about yourself.', tip: 'Keep it to three parts: who you are, something you built or learned, and what you want next. About 30 seconds.' },
  { q: 'Tell me about a project you are proud of.', tip: 'Say what the problem was, what you made, one thing that went wrong, and how you fixed it.' },
  { q: 'What do you do when you are stuck?', tip: 'Good answers show a method: re-read the error, try a smaller version, search, then ask for help with what you already tried.' },
  { q: 'Tell me about a time you worked in a team.', tip: 'Be specific about your own part, and give credit to others.' },
  { q: 'What is something you want to get better at?', tip: 'Choose a real skill, and say what you are already doing to improve it.' },
  { q: 'Why do you want this opportunity?', tip: 'Connect what they do to something you care about. Show you did a little research.' },
];
