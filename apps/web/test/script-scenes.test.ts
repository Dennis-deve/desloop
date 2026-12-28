import test from 'node:test';
import assert from 'node:assert/strict';
import { parseScript, secondsFor, wrap, emojiFor } from '../lib/script-scenes.ts';

const SAMPLE = `Hook: Ever wondered how a phone knows where you are?
Scene 1: What is GPS
Narration: GPS uses satellites to find your place on a map. It is used by taxis and farmers.
On screen: GPS finds where you are
Shot: a phone showing a map of Ghana
**Scene 2: Why it matters**
**Narration:** Delivery riders use it every day.
**On screen:** Used every day
Recap: GPS uses satellites.
Try it: Find your school on a map.`;

test('parses hook, scenes, recap and try it', () => {
  const s = parseScript(SAMPLE);
  assert.deepEqual(s.map((x) => x.kind), ['hook', 'scene', 'scene', 'recap', 'try']);
  assert.equal(s[1].title, 'What is GPS');
  assert.match(s[1].narration, /satellites/);
  assert.equal(s[1].onScreen, 'GPS finds where you are');
  assert.equal(s[1].emoji, '📱');
  assert.equal(s[2].title, 'Why it matters');
  assert.equal(s[2].narration, 'Delivery riders use it every day.');
});
test('copes with rubbish and empty text', () => {
  assert.deepEqual(parseScript(''), []);
  assert.deepEqual(parseScript('nothing useful here'), []);
  assert.equal(parseScript('Narration: just a voice line').length, 1);
});
test('timing is sensible', () => {
  assert.equal(secondsFor('hi'), 3);
  assert.ok(secondsFor('word '.repeat(24)) > 9 && secondsFor('word '.repeat(24)) < 12);
  assert.equal(secondsFor('word '.repeat(500)), 30);
});
test('wraps and picks emoji', () => {
  assert.deepEqual(wrap('one two three four', 9), ['one two', 'three', 'four']);
  assert.equal(emojiFor('a seed growing', 0), '🌱');
  assert.equal(emojiFor('zzz', 1), '🚀');
});
