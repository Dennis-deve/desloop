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

test('a text match does not claim to validate markup or run code', () => {
  // This is deliberately only a substring check: lesson feedback must not call it a working program.
  assert.equal(checkExercise(['<h1>', '</h1>'], '<!-- <h1></h1> -->').passed, true);
});
