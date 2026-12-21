import test from 'node:test';
import assert from 'node:assert/strict';
import { checkPassword, analyseUrl, caesar, crack, CIPHER_PUZZLES, makeLog, worstOffender, PHISH, CODE_REVIEWS, CYBER_RULES } from '../lib/cyber.ts';
import { allowed } from '../lib/age.ts';

test('age rules: bands open only what they should', () => {
  assert.ok(allowed('7-12', '7-12') && !allowed('13-17', '7-12') && allowed('13-17', 'adult') && !allowed('adult', '13-17'));
  assert.ok(!allowed('13-17', null) && !allowed('adult', 'nonsense'));
});
test('cyber rules: children never get cipher, log or code modules, and everyone is defensive', () => {
  assert.deepEqual(CYBER_RULES['7-12'].modules, ['password', 'phishing']);
  assert.ok(!CYBER_RULES['13-17'].modules.includes('code') && CYBER_RULES.adult.modules.includes('code'));
  assert.ok(CYBER_RULES['13-17'].pledge && CYBER_RULES.adult.pledge && !CYBER_RULES['7-12'].pledge);
});
test('passwords: common and short are weak, long and mixed are strong, empty is safe', () => {
  assert.equal(checkPassword('password').score, 0);
  assert.equal(checkPassword('Password1').score <= 1, true);
  assert.ok(checkPassword('maize-Lantern-47-river-Cloud').score >= 3);
  assert.ok(checkPassword('abc').tips.length > 0);
  assert.deepEqual([checkPassword('').score, checkPassword('').crackTime], [0, '']);
  assert.ok(checkPassword('aaaa1234').score <= 1);
});
test('urls: lookalikes, http, @ tricks and bad endings are flagged; a clean https address is not', () => {
  assert.equal(analyseUrl('https://books.example/cart').risk, 'low');
  const bad = analyseUrl('http://momopay-verify.top/login'); assert.equal(bad.risk, 'high');
  assert.ok(analyseUrl('https://schoo1portal.example/login').flags.some((f) => f.id === 'lookalike'));
  assert.ok(analyseUrl('https://bank0ne.com').flags.some((f) => f.id === 'lookalike'));
  assert.ok(analyseUrl('https://bankone.com@evil.top/x').flags.some((f) => f.id === 'at'));
  assert.ok(analyseUrl('http://192.168.1.5/login').flags.some((f) => f.id === 'ip'));
  assert.ok(analyseUrl('https://bankone.secure-login.example.com/x').flags.some((f) => f.id === 'brand-elsewhere'));
  assert.equal(analyseUrl('not a url at all %%').flags[0].id, 'invalid');
});
test('phishing set: a balanced mix, each with clues, and the flagged ones really get flagged', () => {
  assert.ok(PHISH.filter((p) => p.phishing).length >= 3 && PHISH.filter((p) => !p.phishing).length >= 3);
  assert.ok(PHISH.every((p) => p.clues.length > 0));
  for (const p of PHISH.filter((x) => x.url)) assert.equal(analyseUrl(p.url!).risk !== 'low', p.phishing, `${p.id}: the address check should agree with the answer`);
});
test('ciphers: round trip, and cracking finds the right shift for every puzzle', () => {
  assert.equal(caesar(caesar('Hello, World!', 5), -5), 'Hello, World!');
  assert.equal(caesar('abc', 29), 'def');
  for (const p of CIPHER_PUZZLES) { const c = caesar(p.plain, p.shift); assert.notEqual(c, p.plain); assert.equal(crack(c)[0].text, p.plain); assert.equal(crack(c)[0].shift, p.shift); }
});
test('logs: the attacker is the busiest failure, and the log is repeatable', () => {
  const a = makeLog(7), b = makeLog(7);
  assert.deepEqual(a, b);
  const w = worstOffender(a.lines); assert.equal(w.ip, a.attacker); assert.ok(w.failures >= 10);
  assert.deepEqual(worstOffender([]), { ip: '', failures: 0 });
});
test('code reviews: each has exactly one right answer', () => {
  for (const c of CODE_REVIEWS) assert.equal(c.options.filter((o) => o[1]).length, 1, c.id);
});
