import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { cachedAccountAge, refreshAccountAge } from '../lib/account-age.ts';
import { allowed } from '../lib/age.ts';

const adult = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const child = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const token = (sub: string, extra = '') => `header.${Buffer.from(JSON.stringify({ sub, typ: 'access', extra })).toString('base64url')}.signature`;
const adultToken = token(adult), childToken = token(child);
function memory() {
  const data = new Map<string, string>();
  return { data, getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); } };
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

test('the legacy shared age and other accounts are never used as this account’s offline band', () => {
  const storage = memory();
  storage.setItem('desloop.ageBand', 'adult');
  storage.setItem(`desloop.ageBand.v2.${adult}`, 'adult');
  assert.equal(cachedAccountAge(adultToken, storage), 'adult');
  assert.equal(cachedAccountAge(childToken, storage), null);
  assert.equal(allowed('13-17', cachedAccountAge(childToken, storage)), false);
  assert.equal(cachedAccountAge('', storage), null);
  assert.equal(cachedAccountAge('invalid', storage), null);
  assert.equal(storage.getItem('desloop.ageBand'), 'adult', 'unknown legacy data is preserved but not used');
});

test('only known bands are read, and unavailable storage falls back to the youngest', () => {
  const storage = memory();
  storage.setItem(`desloop.ageBand.v2.${child}`, 'administrator');
  assert.equal(cachedAccountAge(childToken, storage), null);
  assert.equal(cachedAccountAge(childToken, null), null);
  assert.equal(cachedAccountAge(childToken, { ...storage, getItem: () => { throw new Error('denied'); } }), null);
  assert.equal(allowed('adult', cachedAccountAge(childToken, storage)), false);
});

test('a matching server profile is cached only for its current account', async () => {
  const storage = memory();
  const published: Array<string | null> = [];
  await refreshAccountAge(adultToken, () => token(adult, 'rotated'), async () => ({ id: adult, role: 'student', ageBand: 'adult' }), () => true, storage, (age) => published.push(age));
  assert.deepEqual(published, ['adult']);
  assert.equal(cachedAccountAge(adultToken, storage), 'adult');
  assert.equal(cachedAccountAge(childToken, storage), null);
});

test('a late response cannot set or cache another account’s age', async () => {
  const storage = memory();
  const response = deferred<{ id: string; role: string; ageBand: string }>();
  let current = adultToken;
  const published: Array<string | null> = [];
  const task = refreshAccountAge(adultToken, () => current, () => response.promise, () => true, storage, (age) => published.push(age));
  current = childToken;
  response.resolve({ id: adult, role: 'student', ageBand: 'adult' });
  await task;
  assert.deepEqual(published, []);
  assert.equal(cachedAccountAge(adultToken, storage), null);
  assert.equal(cachedAccountAge(childToken, storage), null);
});

test('ignores mismatched profile IDs, signed out sessions, and cancelled views', async () => {
  for (const [current, id, live] of [[childToken, adult, true], ['', adult, true], [adultToken, child, true], [adultToken, adult, false]] as const) {
    const storage = memory();
    const published: Array<string | null> = [];
    await refreshAccountAge(adultToken, () => current, async () => ({ id, role: 'student', ageBand: 'adult' }), () => live, storage, (age) => published.push(age));
    assert.deepEqual(published, []);
    assert.equal(cachedAccountAge(adultToken, storage), null);
  }
});

test('invalid or non-student profile clears stale age; offline retains the account cache', async () => {
  const storage = memory();
  storage.setItem(`desloop.ageBand.v2.${adult}`, 'adult');
  let age: string | null = 'unmodified';
  await refreshAccountAge(adultToken, () => adultToken, async () => { throw new Error('offline'); }, () => true, storage, (value) => { age = value; });
  assert.equal(age, 'unmodified');
  assert.equal(cachedAccountAge(adultToken, storage), 'adult');
  await refreshAccountAge(adultToken, () => adultToken, async () => ({ id: adult, role: 'parent', ageBand: 'adult' }), () => true, storage, (value) => { age = value; });
  assert.equal(age, null);
  assert.equal(cachedAccountAge(adultToken, storage), null);
});
