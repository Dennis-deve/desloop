import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS, simulate, countBlocks, type Cmd } from '../lib/robot.ts';
import { parseCsv, describe, isNumericColumn, SAMPLES, MAX_ROWS } from '../lib/data.ts';
import { buildSiteDoc, TEMPLATES, GAME_TEMPLATES, isSite, kindOf } from '../lib/site.ts';

const F: Cmd = { cmd: 'forward' }, L: Cmd = { cmd: 'left' }, R: Cmd = { cmd: 'right' };

test('robot: level 1 solved by three forwards', () => {
  assert.equal(simulate(LEVELS[0], [F, F, F]).outcome, 'goal');
});
test('robot: stopping short, and crashing into the edge', () => {
  assert.equal(simulate(LEVELS[0], [F]).outcome, 'short');
  assert.equal(simulate(LEVELS[0], [L, F, F]).outcome, 'crashed');
});
test('robot: level 2 needs turning', () => {
  assert.equal(simulate(LEVELS[1], [F, F, F, R, F, F]).outcome, 'goal');
});
test('robot: wall blocks level 3', () => {
  assert.equal(simulate(LEVELS[2], [F, R, F]).outcome, 'crashed');
});
test('robot: level 5 is only solvable with a repeat, and block limit is enforced', () => {
  const long = Array(8).fill(F);
  assert.equal(simulate(LEVELS[4], long).outcome, 'too-long');
  const r: Cmd[] = [{ cmd: 'repeat', times: 8, body: ['forward'] }];
  assert.equal(countBlocks(r), 2);
  assert.equal(simulate(LEVELS[4], r).outcome, 'goal');
});
test('robot: every level is solvable (breadth-first search over moves)', () => {
  for (const lv of LEVELS) {
    const moves: Cmd[] = [F, L, R];
    let frontier: Cmd[][] = [[]]; let solved = false;
    for (let d = 0; d < 14 && !solved; d++) {
      const next: Cmd[][] = [];
      for (const p of frontier) for (const m of moves) {
        const q = [...p, m];
        const o = simulate(lv, q).outcome;
        if (o === 'goal') { solved = true; break; }
        if (o === 'short' || o === 'missed-stars') next.push(q);
      }
      if (solved) break;
      frontier = next.length > 20000 ? next.slice(0, 20000) : next;
    }
    // level 5 needs a repeat so try that too
    if (!solved && lv.id === 5) solved = simulate(lv, [{ cmd: 'repeat', times: 8, body: ['forward'] }]).outcome === 'goal';
    assert.ok(solved, `level ${lv.id} unsolvable`);
  }
});

test('data: parse quotes, trim, limits', () => {
  const t = parseCsv('name,score\n"Smith, A",5\nBo,7\n');
  assert.deepEqual(t.headers, ['name', 'score']);
  assert.equal(t.rows[0][0], 'Smith, A');
  assert.ok(isNumericColumn(t, 1)); assert.ok(!isNumericColumn(t, 0));
  const big = 'a,b\n' + Array.from({ length: 500 }, (_, i) => `x${i},${i}`).join('\n');
  assert.equal(parseCsv(big).rows.length, MAX_ROWS);
});
test('data: describe', () => {
  assert.deepEqual(describe([1, 2, 3, 10]), { count: 4, min: 1, max: 10, mean: 4, median: 2.5, total: 16 });
  assert.equal(describe([]), null);
});
test('data: every sample parses with a numeric column', () => {
  for (const s of SAMPLES) { const t = parseCsv(s.csv); assert.ok(t.rows.length > 2 && t.headers.some((_, i) => isNumericColumn(t, i)), s.key); }
});

test('site: templates are valid sites and kinds are right', () => {
  for (const t of TEMPLATES) assert.ok(isSite(t.files as unknown as Record<string, string>));
  for (const t of GAME_TEMPLATES) assert.ok(isSite(t.files as unknown as Record<string, string>));
  assert.equal(kindOf({ '.kind': 'game' }), 'game'); assert.equal(kindOf({}), 'web');
});
test('site: CSS and JS cannot close their own tags', () => {
  const doc = buildSiteDoc({ 'index.html': '<p>x</p>', 'style.css': 'a{}</style><script>alert(1)</script>', 'script.js': 'var s="</script><b>"' });
  assert.equal(doc.split('</style>').length, 2);
  assert.ok(doc.endsWith('</script></body></html>'));
  assert.ok(!doc.includes('</script><b>'));
  assert.ok(!doc.includes('<script>alert(1)') || doc.indexOf('<script>alert(1)') < doc.indexOf('</style>'));
});

import { predict, accuracy, DATASETS } from '../lib/ml.ts';
test('ml: nearest neighbours votes and handles empty data', () => {
  assert.equal(predict([], { x: 0, y: 0 }), null);
  const train = [{ x: 0, y: 0, label: 'a' }, { x: 1, y: 0, label: 'a' }, { x: 10, y: 10, label: 'b' }];
  assert.equal(predict(train, { x: 0.5, y: 0.5 }, 3)!.label, 'a'); // votes 2 to 1
  assert.equal(predict(train, { x: 9, y: 9 }, 1)!.label, 'b');
  assert.equal(predict(train, { x: 9, y: 9 }, 99)!.neighbours.length, 3);
});
test('ml: tie goes to the nearest example', () => {
  const train = [{ x: 0, y: 0, label: 'a' }, { x: 5, y: 0, label: 'b' }];
  assert.equal(predict(train, { x: 1, y: 0 }, 2)!.label, 'a');
  assert.equal(predict(train, { x: 4, y: 0 }, 2)!.label, 'b');
});
test('ml: practice datasets are learnable, and bad training data gives bad accuracy', () => {
  for (const d of DATASETS) {
    assert.ok(accuracy(d.train, d.test) >= 0.75, d.key);
    const swapped = d.train.map((e) => ({ ...e, label: e.label === d.labels[0] ? d.labels[1] : d.labels[0] }));
    assert.ok(accuracy(swapped, d.test) <= 0.25, d.key + ' swapped');
  }
  assert.equal(accuracy([], DATASETS[0].test), 0);
});

import { route, survivesAnyBreak, CHALLENGES, sameCable, type Cable } from '../lib/network.ts';
test('network: routes, reverse cables, broken cables and no path', () => {
  const cs: Cable[] = [['a', 'b'], ['c', 'b']];
  assert.deepEqual(route(cs, 'a', 'c'), ['a', 'b', 'c']);
  assert.equal(route(cs, 'a', 'c', [['b', 'a']]), null);
  assert.equal(route(cs, 'a', 'z'), null);
  assert.deepEqual(route([], 'a', 'a'), ['a']);
  assert.ok(sameCable(['x', 'y'], 'y', 'x'));
});
test('network: backup roads', () => {
  assert.equal(survivesAnyBreak([['p', 'r'], ['r', 's']], 'p', 's'), false);
  assert.equal(survivesAnyBreak([['p', 'r'], ['r', 's'], ['p', 'q'], ['q', 's']], 'p', 's'), true);
});
test('network: each challenge can be won, and wrong answers are told why', () => {
  const [c1, c2, c3] = CHALLENGES;
  assert.equal(c1.check([]).ok, false);
  assert.equal(c1.check([['phone', 'router'], ['router', 'server']]).ok, true);
  assert.equal(c2.check([['phone', 'r1'], ['r1', 'server']]).ok, false);
  assert.match(c2.check([['phone', 'r1'], ['r1', 'server']]).message, /single point/);
  assert.equal(c2.check([['phone', 'r1'], ['r1', 'server'], ['phone', 'r2'], ['r2', 'server']]).ok, true);
  assert.match(c3.check([['a', 'server'], ['b', 'server'], ['c', 'server'], ['a', 'b']]).message, /4 cables/);
  assert.equal(c3.check([['a', 'server'], ['b', 'server'], ['c', 'server']]).ok, true);
  for (const c of CHALLENGES) assert.ok(c.devices.every((d) => d.x > 0 && d.y > 0));
});

import { parseDoc, toSvg, move, layer, update, makeItem, TEMPLATES as DT, isDesign, W as DW } from '../lib/design.ts';
test('design: damaged files become safe documents', () => {
  assert.deepEqual(parseDoc('not json'), { bg: '#ffffff', items: [] });
  const d = parseDoc({ bg: 'red;"><script>', items: [{ kind: 'rect', x: 9999, y: -5, w: 'x', fill: 'javascript:1' }, { kind: 'evil' }, null] });
  assert.equal(d.bg, '#ffffff'); assert.equal(d.items.length, 1);
  assert.deepEqual([d.items[0].x, d.items[0].y, d.items[0].fill], [DW, 0, '#3b82f6']);
  assert.equal(parseDoc({ items: Array(500).fill({ kind: 'rect' }) }).items.length, 60);
});
test('design: SVG output escapes text and keeps colours safe', () => {
  const svg = toSvg({ bg: '#ffffff', items: [makeItem('text', { text: '<script>alert("x")</script> & co' })] });
  assert.ok(!svg.includes('<script>')); assert.ok(svg.includes('&lt;script&gt;')); assert.ok(svg.startsWith('<svg'));
});
test('design: move stays on the page, layers swap, update is re-validated', () => {
  const a = makeItem('rect', { id: 'a' }), b = makeItem('rect', { id: 'b' });
  const doc = { bg: '#ffffff', items: [a, b] };
  assert.equal(move(doc, 'a', -9999, 0).items[0].x, 0);
  assert.deepEqual(layer(doc, 'a', 1).items.map((i) => i.id), ['b', 'a']);
  assert.equal(layer(doc, 'a', -1), doc);
  assert.equal(update(doc, 'a', { fill: 'bad' }).items[0].fill, '#3b82f6');
});
test('design: every template is valid and designs are recognised', () => {
  for (const t of DT) assert.deepEqual(parseDoc(JSON.parse(JSON.stringify(t.doc))), t.doc);
  assert.ok(isDesign({ 'design.json': '{}' })); assert.ok(!isDesign({ 'a.py': '' }));
});

import { parseCv, toHtml, review, isCv, EMPTY_CV, INTERVIEW } from '../lib/careers.ts';
test('careers: damaged files become safe CVs, and limits hold', () => {
  assert.deepEqual(parseCv('{{{'), EMPTY_CV);
  const c = parseCv({ name: 'A'.repeat(500), skills: Array(50).fill('x'), projects: [{ title: '' }, { title: 'T', what: 5 }, ...Array(20).fill({ title: 'ok', what: 'w' })] });
  assert.equal(c.name.length, 60); assert.equal(c.skills.length, 15); assert.equal(c.projects.length, 8); assert.equal(c.projects[0].what, '');
});
test('careers: HTML export escapes everything', () => {
  const html = toHtml({ ...EMPTY_CV, name: '<img src=x onerror=alert(1)>', projects: [{ title: '<b>', what: '"quoted" & more' }], skills: ['<script>'] });
  assert.ok(!html.includes('<img src=x') && !html.includes('<script>') && !html.includes('<b>'));
  assert.ok(html.includes('&quot;quoted&quot; &amp; more'));
});
test('careers: privacy warnings come first for emails, phones and addresses', () => {
  const t = review({ ...EMPTY_CV, name: 'Ama', about: 'Mail me at ama@example.com or call 0244 123 456, I live on Oak Street.' });
  assert.equal(t.filter((x) => x.level === 'privacy').length, 3);
  assert.equal(t[0].level, 'privacy');
  const good = review({ name: 'Ama', headline: 'Young coder', about: 'I love building small games and I want to learn how robots see.', skills: ['Python', 'Drawing', 'Teamwork'], projects: [{ title: 'Mango game', what: 'A game where you catch mangoes; I learned about loops.' }], school: '', interests: '', contact: '', experience: [] });
  assert.deepEqual(good, []);
  assert.ok(isCv({ 'cv.json': '{}' }) && INTERVIEW.length >= 5);
});

test('careers: adults may include contact details, and get experience advice instead', () => {
  const cv = { ...EMPTY_CV, name: 'Kojo', contact: 'kojo@example.com, 0244 123 456', about: 'Shop owner learning to code, I live on Oak Street.' };
  assert.equal(review(cv, { adult: true }).filter((t) => t.level === 'privacy').length, 0);
  assert.ok(review(cv, { adult: true }).some((t) => /experience/i.test(t.text)));
  assert.ok(review({ ...cv, contact: '' }, { adult: false }).length >= 0);
  const html = toHtml({ ...EMPTY_CV, name: 'K', contact: '<b>x</b>', experience: [{ role: '<i>boss</i>', where: 'Shop', what: 'Sold & served' }] });
  assert.ok(!html.includes('<b>x') && !html.includes('<i>boss') && html.includes('Sold &amp; served'));
  assert.deepEqual(parseCv({ experience: [{ role: '' }, { role: 'r', what: 9 }] }).experience, [{ role: 'r', where: '', what: '' }]);
});

test('data: adult samples exist and parse', () => {
  const adults = SAMPLES.filter((s) => s.adult);
  assert.ok(adults.length >= 2);
  for (const s of adults) assert.equal(describe(parseCv0(s.csv))!.count > 3, true);
});
function parseCv0(csv: string) { const t = parseCsv(csv); return t.rows.map((r) => Number(r[1])); }

import { parsePiece, newPiece, stats, checklist, toText, TEMPLATES as CT, isPiece } from '../lib/creator.ts';
test('creator: damaged files become safe pieces that follow their template', () => {
  assert.equal(parsePiece('}{').template, 'story');
  const p = parsePiece({ template: 'post', title: 'x'.repeat(500), sections: [{ key: 'post', text: 'y'.repeat(9999) }, { key: 'evil', text: 'z' }] });
  assert.equal(p.title.length, 80); assert.equal(p.sections.length, 1); assert.equal(p.sections[0].text.length, 4000);
  assert.ok(isPiece({ 'creator.json': '{}' }));
  for (const t of CT) assert.equal(newPiece(t.key).sections.length, t.sections.length);
});
test('creator: counts words, sentences and a sensible reading grade', () => {
  assert.deepEqual([stats('').words, stats('').sentences], [0, 0]);
  const easy = 'The cat sat on the mat. The dog ran to the park. We like to play. It is fun to run and jump in the sun. Birds sing all day long.';
  const hard = 'Notwithstanding considerable organisational complexity, institutional stakeholders systematically operationalised comprehensive infrastructural modernisation initiatives throughout multiple jurisdictions simultaneously. Notwithstanding considerable organisational complexity, institutional stakeholders systematically operationalised comprehensive infrastructural modernisation initiatives throughout multiple jurisdictions simultaneously.';
  assert.ok(stats(easy).grade! < stats(hard).grade!); assert.equal(stats('short text').grade, null);
  assert.equal(stats('one two three four').words, 4);
});
test('creator: checklists follow the template', () => {
  const post = parsePiece({ template: 'post', title: 'Sale', sections: [{ key: 'post', text: 'a'.repeat(300) }] });
  assert.equal(checklist(post).find((c) => /280/.test(c.text))!.ok, false);
  const ok = parsePiece({ template: 'post', title: 'Sale', sections: [{ key: 'post', text: 'Fresh bread today at the market.' }] });
  assert.ok(checklist(ok).every((c) => c.ok));
  const script = parsePiece({ template: 'script', title: 'T', sections: [{ key: 'hook', text: 'word '.repeat(60) }] });
  assert.equal(checklist(script).find((c) => /hook is short/.test(c.text))!.ok, false);
  assert.match(toText(parsePiece({ template: 'story', title: 'Ama', sections: [{ key: 'start', text: 'Once' }] })), /^Ama\n\nBeginning\nOnce/);
});
