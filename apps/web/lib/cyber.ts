/** Cyber Range: defensive security skills, all simulated on the device. Nothing here touches a real system or the network. */
import type { Band } from './age';

/** The age rules. Younger learners get safety habits; older learners add how attacks are spotted and stopped. No band gets attack tools. */
export const CYBER_RULES: Record<Band, { title: string; modules: ('password' | 'phishing' | 'cipher' | 'logs' | 'code')[]; summary: string; pledge: boolean }> = {
  '7-12': { title: 'Cyber safety', modules: ['password', 'phishing'], summary: 'Strong passwords and spotting tricks online. Safety habits only.', pledge: false },
  '13-17': { title: 'Cyber defence', modules: ['password', 'phishing', 'cipher', 'logs'], summary: 'Add codes and ciphers and reading logs to catch an attacker. Defensive skills on practice data.', pledge: true },
  adult: { title: 'Cyber defence and secure code', modules: ['password', 'phishing', 'cipher', 'logs', 'code'], summary: 'Everything above, plus reviewing code for common vulnerabilities and choosing the fix.', pledge: true },
};
export const PLEDGE = 'I will only practise on the practice systems inside desloop. I will never test, scan or try to get into anything that belongs to someone else, because that is a crime and it hurts people.';

// ---------------------------------------------------------------- passwords
const COMMON = ['password', '123456', '12345678', 'qwerty', 'abc123', 'letmein', 'iloveyou', 'admin', 'welcome', 'monkey', 'dragon', 'football', 'ghana', 'accra', 'password1', '111111', '000000', 'sunshine', 'princess', 'login'];
export interface PwResult { score: 0 | 1 | 2 | 3 | 4; label: string; crackTime: string; tips: string[] }

function human(seconds: number): string {
  if (seconds < 1) return 'less than a second';
  const units: [number, string][] = [[31557600 * 1000, 'centuries'], [31557600, 'years'], [86400, 'days'], [3600, 'hours'], [60, 'minutes'], [1, 'seconds']];
  for (const [n, u] of units) if (seconds >= n) { const v = Math.round(seconds / n); return u === 'centuries' ? 'many centuries' : `about ${v} ${u}`; }
  return 'seconds';
}
/** A teaching estimate, not a security guarantee. Assumes an attacker who can try ten billion guesses a second. */
export function checkPassword(pw: string): PwResult {
  const tips: string[] = [];
  const lower = pw.toLowerCase();
  const common = COMMON.some((c) => lower === c || (lower.includes(c) && pw.length < c.length + 4));
  let pool = 0;
  if (/[a-z]/.test(pw)) pool += 26; if (/[A-Z]/.test(pw)) pool += 26; if (/\d/.test(pw)) pool += 10; if (/[^A-Za-z0-9]/.test(pw)) pool += 32;
  const repeated = /(.)\1{2,}/.test(pw), sequence = /(0123|1234|2345|3456|4567|5678|6789|abcd|bcde|qwer|asdf)/i.test(pw);
  let guesses = pool ? Math.pow(pool, pw.length) : 1;
  if (common) guesses = Math.min(guesses, 1000);
  if (repeated || sequence) guesses = Math.sqrt(guesses);
  if (pw.length < 12) tips.push('Make it at least 12 characters. Length matters most.');
  if (common) tips.push('That is a very common password. Attackers try these first.');
  if (repeated) tips.push('Avoid repeated characters like "aaa".');
  if (sequence) tips.push('Avoid runs like "1234" or "qwer".');
  if (pw && !(/[A-Z]/.test(pw) && /[a-z]/.test(pw) && /\d/.test(pw))) tips.push('Mix capitals, small letters and numbers, or use four random words.');
  const seconds = guesses / 1e10;
  const score = (!pw || seconds < 1 ? 0 : seconds < 3600 ? 1 : seconds < 86400 * 365 ? 2 : seconds < 86400 * 365 * 1000 ? 3 : 4) as PwResult['score'];
  return { score, label: ['Very weak', 'Weak', 'Okay', 'Strong', 'Very strong'][score], crackTime: pw ? human(seconds) : '', tips: tips.slice(0, 4) };
}

// ---------------------------------------------------------------- phishing
export interface UrlFlag { id: string; text: string }
const BRANDS = ['momopay', 'bankone', 'schoolportal', 'paysafe', 'mailbox'];
const BAD_TLDS = ['xyz', 'top', 'click', 'icu', 'work', 'zip'];
function lev(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
/** Looks only at the text of a web address. It never opens it. */
export function analyseUrl(raw: string): { flags: UrlFlag[]; risk: 'low' | 'medium' | 'high'; host: string } {
  const flags: UrlFlag[] = [];
  let u: URL | null = null;
  try { u = new URL(/^[a-z]+:\/\//i.test(raw) ? raw : `http://${raw}`); } catch { /* not a URL */ }
  if (!u) return { flags: [{ id: 'invalid', text: 'This does not look like a web address.' }], risk: 'medium', host: '' };
  const host = u.hostname.toLowerCase();
  if (u.protocol !== 'https:') flags.push({ id: 'http', text: 'It does not use https, so the connection is not protected.' });
  if (/@/.test(raw.split('?')[0].replace(/^[a-z]+:\/\//i, '').split('/')[0])) flags.push({ id: 'at', text: 'It has an @ sign. Everything before the @ is ignored, which is a classic trick.' });
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) flags.push({ id: 'ip', text: 'It uses numbers instead of a name.' });
  if (host.includes('xn--')) flags.push({ id: 'puny', text: 'It uses look-alike letters from another alphabet.' });
  const parts = host.split('.');
  if (parts.length > 4) flags.push({ id: 'subs', text: 'It has a lot of dots. Attackers hide the real name in a long address.' });
  const tld = parts[parts.length - 1];
  if (BAD_TLDS.includes(tld)) flags.push({ id: 'tld', text: `.${tld} addresses are often used for scams.` });
  const reg = parts.slice(-2, -1)[0] ?? '';
  for (const b of BRANDS) {
    if (reg !== b && lev(reg.replace(/-/g, ''), b) <= 2 && reg.length > 3) flags.push({ id: 'lookalike', text: `"${reg}" is almost "${b}" but not the same. Look-alike names are a trick.` });
    else if (reg !== b && host.includes(b)) flags.push({ id: 'brand-elsewhere', text: `"${b}" appears in the address but the real site is "${parts.slice(-2).join('.')}".` });
  }
  const risk = flags.length >= 2 ? 'high' : flags.length === 1 ? 'medium' : 'low';
  return { flags, risk, host };
}

export interface Phish { id: string; channel: 'SMS' | 'Email' | 'Website'; from: string; text: string; url?: string; phishing: boolean; clues: string[] }
/** Made-up messages for practice. The companies and addresses are fictional. */
export const PHISH: Phish[] = [
  { id: 'p1', channel: 'SMS', from: '+000 555 0101', text: 'MoMoPay: Your wallet is blocked! Verify now to avoid losing your money: ', url: 'http://momopay-verify.top/login', phishing: true, clues: ['Urgent threat', 'Asks you to click a link', 'Address is not the real MoMoPay site'] },
  { id: 'p2', channel: 'SMS', from: 'MoMoPay', text: 'You sent GH₵20 to Ama on 12 Dec. Balance GH₵145. Dial *000# any time for help.', phishing: false, clues: ['No link', 'No threat or hurry', 'Matches something you did'] },
  { id: 'p3', channel: 'Email', from: 'prize@free-gifts.click', text: 'Congratulations! You won a new phone. Send your password and ID to claim it today.', phishing: true, clues: ['A prize you never entered for', 'Asks for your password', 'Strange sender address'] },
  { id: 'p4', channel: 'Email', from: 'teacher@schoolportal.example', text: 'Hello class, the science homework is on page 40. It is due on Friday. See you Monday.', phishing: false, clues: ['Normal request', 'Nothing about passwords or money', 'Matches how your teacher writes'] },
  { id: 'p5', channel: 'Website', from: 'Login page', text: 'A page that looks like your school portal asks for your username and password.', url: 'https://schoo1portal.example/login', phishing: true, clues: ['Address uses a number 1 instead of the letter l', 'You reached it from a message, not by typing the address'] },
  { id: 'p6', channel: 'Email', from: 'BankOne Alerts', text: 'Your monthly statement is ready. Sign in to the BankOne app to read it. We will never ask for your PIN by email.', phishing: false, clues: ['Tells you to open the app yourself', 'No link and no hurry', 'Reminds you not to share your PIN'] },
  { id: 'p7', channel: 'SMS', from: 'Unknown', text: 'Hi, it is your cousin. I lost my phone, please send GH₵200 now, I will pay you back. Do not call.', phishing: true, clues: ['Money request in a hurry', 'Tells you not to call', 'Unknown number pretending to be family'] },
  { id: 'p8', channel: 'Website', from: 'Shop', text: 'You are buying a book. The page address starts with https and shows the shop name you typed.', url: 'https://books.example/cart', phishing: false, clues: ['https', 'You typed the address yourself'] },
];

// ---------------------------------------------------------------- ciphers
export function caesar(text: string, shift: number): string {
  const s = ((shift % 26) + 26) % 26;
  return text.replace(/[a-z]/gi, (c) => { const base = c <= 'Z' ? 65 : 97; return String.fromCharCode(((c.charCodeAt(0) - base + s) % 26) + base); });
}
const WORDS = ['the', 'and', 'you', 'are', 'for', 'is', 'to', 'we', 'it', 'in', 'of', 'a', 'i', 'my', 'this', 'be', 'on', 'meet', 'at', 'school', 'code', 'secret', 'message'];
/** Tries all 25 shifts and ranks them by how English they look. Shows why a Caesar cipher is weak. */
export function crack(cipher: string): { shift: number; text: string; score: number }[] {
  const out = [];
  for (let k = 1; k < 26; k++) { const text = caesar(cipher, -k); const score = text.toLowerCase().split(/[^a-z]+/).filter((w) => WORDS.includes(w)).length; out.push({ shift: k, text, score }); }
  return out.sort((a, b) => b.score - a.score || a.shift - b.shift);
}
export const CIPHER_PUZZLES = [
  { id: 'c1', plain: 'Meet me at the school gate', shift: 3 },
  { id: 'c2', plain: 'The secret code is open', shift: 7 },
  { id: 'c3', plain: 'You are doing great work', shift: 13 },
];

// ---------------------------------------------------------------- logs
/** A made-up server log with one attacker hiding in normal traffic. Deterministic, so it can be tested. */
export function makeLog(seed = 7): { lines: string[]; attacker: string } {
  let s = seed; const rnd = (n: number) => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s % n; };
  const users = ['ama', 'kofi', 'esi', 'yaw', 'admin'];
  const ips = ['10.0.0.11', '10.0.0.12', '10.0.0.13', '10.0.0.14', '10.0.0.15'];
  const attacker = '203.0.113.99';
  const lines: string[] = [];
  for (let i = 0; i < 40; i++) {
    const t = `08:${String(10 + Math.floor(i / 2)).padStart(2, '0')}:${String((i * 7) % 60).padStart(2, '0')}`;
    if (i >= 10 && i < 26) lines.push(`${t} LOGIN FAILED user=admin ip=${attacker}`);
    else if (rnd(8) === 0) lines.push(`${t} LOGIN FAILED user=${users[rnd(4)]} ip=${ips[rnd(5)]}`);
    else lines.push(`${t} LOGIN OK user=${users[rnd(5)]} ip=${ips[rnd(5)]}`);
  }
  return { lines, attacker };
}
/** The address with the most failed logins, and how many. */
export function worstOffender(lines: string[]): { ip: string; failures: number } {
  const n = new Map<string, number>();
  for (const l of lines) { const m = /LOGIN FAILED .* ip=([\d.]+)/.exec(l); if (m) n.set(m[1], (n.get(m[1]) ?? 0) + 1); }
  const [ip, failures] = [...n.entries()].sort((a, b) => b[1] - a[1])[0] ?? ['', 0];
  return { ip, failures };
}

// ---------------------------------------------------------------- secure code (adults)
export const CODE_REVIEWS = [
  { id: 'sql', title: 'Look up a user', code: 'query = "SELECT * FROM users WHERE name = \'" + name + "\'"', problem: 'What is wrong with this line?',
    options: [['It builds the query by joining text, so a person can type SQL into the name box and change what the query does.', true], ['It uses the wrong table name.', false], ['It is too short to be secure.', false]] as [string, boolean][],
    fix: 'Use a parameterised query: pass `name` separately from the SQL so it is always treated as data, never as code.' },
  { id: 'pw', title: 'Store a password', code: 'db.save(user, password)', problem: 'What is the safest way to store a password?',
    options: [['Save it as typed so support staff can help users.', false], ['Save only a salted, slow hash (such as scrypt or bcrypt), never the password.', true], ['Encode it with Base64.', false]] as [string, boolean][],
    fix: 'Hash passwords with a slow, salted algorithm. Base64 is not protection, and plain text is a disaster if the database leaks.' },
  { id: 'html', title: 'Show a comment', code: 'page.innerHTML = comment', problem: 'What can go wrong?',
    options: [['A comment containing a script could run in other people\'s browsers (cross-site scripting).', true], ['The comment might be too long.', false], ['Nothing, comments are always safe.', false]] as [string, boolean][],
    fix: 'Show it as text (textContent) or escape it, so it can never become code.' },
];
