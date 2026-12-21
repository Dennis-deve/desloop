import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { checkExercise } from '../lib/exercise-check.ts';

test('lists all required words and tags that are missing', () => {
  assert.deepEqual(checkExercise(['<h1>', '</h1>', 'hello'], '<h1>Hi'), {
    passed: false,
    missing: ['</h1>', 'hello'],
  });
});

test('matches required text without regard to case', () => {
  assert.deepEqual(checkExercise(['<h1>', '</h1>', 'hello'], '<H1>Hello</H1>'), {
    passed: true,
    missing: [],
  });
});

test('returns a fresh list and does not alter the authored requirements', () => {
  const requirements = ['font-size', '24px'];
  const result = checkExercise(requirements, 'font-size');
  result.missing.push('another');
  assert.deepEqual(requirements, ['font-size', '24px']);
  assert.deepEqual(checkExercise(requirements, 'font-size 24px'), { passed: true, missing: [] });
});

test('legacy exercises remain text-only and do not claim to run code', () => {
  assert.equal(checkExercise(['<h1>', '</h1>'], '<!-- <h1></h1> -->').passed, true);
});

test('HTML rules require an actual element containing the text and a closing tag', () => {
  const validation = { kind: 'html' as const, elements: [{ tag: 'h1', textIncludes: 'hello', requireClosingTag: true }] };
  const required = ['<h1>', '</h1>', 'hello'];
  assert.equal(checkExercise(required, '<H1 class="title">Hello <em>world</em></H1>', validation).passed, true);
  for (const code of [
    '<!-- <h1>hello</h1> -->',
    '<h1>hello',
    '<h1>Goodbye</h1><p>hello</p>',
    '<h1><!-- hello --></h1>',
    '<h1><script>hello</script></h1>',
  ]) assert.equal(checkExercise(required, code, validation).passed, false, code);
});

test('HTML rules check multiple elements and still apply other text requirements', () => {
  const validation = { kind: 'html' as const, elements: [{ tag: 'h1' }, { tag: 'p', requireClosingTag: true }] };
  const required = ['<h1>', '<p>', '</p>', 'welcome'];
  assert.equal(checkExercise(required, '<h1>Welcome</h1><p class="intro">Hello</p>', validation).passed, true);
  assert.equal(checkExercise(required, '<h1>Welcome</h1><!-- <p></p> -->', validation).passed, false);
  assert.equal(checkExercise(required, '<h1>Welcome</h1><p>hello', validation).passed, false);
  assert.equal(checkExercise(required, '<h1>Hello</h1><p>Hi</p>', validation).passed, false);
});
