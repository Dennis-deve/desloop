import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { cachedAccountModules, clearAccountModuleCaches, defaultModules, moduleCacheName, refreshAccountModules } from '../lib/account-modules.ts';

const a = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const b = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const jwt = (sub: string, role: string) => `head.${Buffer.from(JSON.stringify({ sub, role, typ: 'access' })).toString('base64url')}.signature`;
const student = jwt(a, 'student'), parent = jwt(a, 'parent'), other = jwt(b, 'student');
function storage() {
  const data = new Map<string, string>();
  return {
    data, get length() { return data.size; },
    key: (index: number) => [...data.keys()][index] ?? null,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); },
  };
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}
const modules = (...keys: string[]) => Response.json(keys.map((key) => ({ key, name: key })));

test('unknown, signed-out, and invalid caches do not enable every module', () => {
  const store = storage();
  store.setItem('desloop.modules', JSON.stringify(['schools', 'social', 'ai-mentor']));
  assert.equal(cachedAccountModules(student, store), null);
  assert.deepEqual(defaultModules(student), ['learn']);
  assert.deepEqual(defaultModules(parent), ['parents']);
  assert.deepEqual(defaultModules('bad'), []);
  assert.equal(moduleCacheName(jwt(a, 'unknown')), null);
  store.setItem(moduleCacheName(student)!, JSON.stringify(['learn', 5]));
  assert.equal(cachedAccountModules(student, store), null);
  assert.ok(store.data.has('desloop.modules'), 'legacy cache stays untouched');
});

test('module caches are isolated by account and role', async () => {
  const store = storage();
  const publications: string[][] = [];
  await refreshAccountModules(student, () => student, async (used) => {
    assert.equal(used, student);
    return modules('learn', 'code-studio', 'learn');
  }, () => true, store, (keys) => publications.push(keys));
  assert.deepEqual(publications, [['learn', 'code-studio']]);
  assert.deepEqual(cachedAccountModules(student, store), ['learn', 'code-studio']);
  assert.equal(cachedAccountModules(other, store), null);
  assert.equal(cachedAccountModules(parent, store), null);
});

test('a delayed response cannot update a different account, role, or a cancelled view', async () => {
  for (const changed of [other, parent, '']) {
    const store = storage();
    const response = deferred<Response>();
    const published: string[][] = [];
    let current = student;
    const task = refreshAccountModules(student, () => current, () => response.promise, () => true, store, (keys) => published.push(keys));
    current = changed;
    response.resolve(modules('learn', 'code-studio'));
    await task;
    assert.deepEqual(published, []);
    assert.equal(cachedAccountModules(student, store), null);
  }
  const store = storage();
  const published: string[][] = [];
  await refreshAccountModules(student, () => student, async () => modules('learn'), () => false, store, (keys) => published.push(keys));
  assert.deepEqual(published, []);
});

test('a late denial from an old token does not clear a newer session for the same account', async () => {
  const store = storage();
  store.setItem(moduleCacheName(student)!, JSON.stringify(['learn', 'code-studio']));
  const response = deferred<Response>();
  const rotated = `${student}-new-signature`;
  let current = student;
  const published: string[][] = [];
  const task = refreshAccountModules(student, () => current, () => response.promise, () => true, store, (keys) => published.push(keys));
  current = rotated;
  response.resolve(new Response('', { status: 401 }));
  await task;
  assert.deepEqual(published, []);
  assert.deepEqual(cachedAccountModules(rotated, store), ['learn', 'code-studio']);
});

test('does not apply a response after an account change while JSON is being read', async () => {
  const store = storage();
  const body = deferred<unknown>();
  const response = { ok: true, json: () => body.promise } as Response;
  let current = student;
  const published: string[][] = [];
  const task = refreshAccountModules(student, () => current, async () => response, () => true, store, (keys) => published.push(keys));
  await Promise.resolve();
  current = other;
  body.resolve([{ key: 'code-studio' }]);
  await task;
  assert.deepEqual(published, []);
  assert.equal(cachedAccountModules(student, store), null);
  assert.equal(cachedAccountModules(other, store), null);
});

test('offline and transient failures retain only this account’s saved modules', async () => {
  for (const status of [408, 429, 500, 503, 0]) {
    const store = storage();
    store.setItem(moduleCacheName(student)!, JSON.stringify(['learn', 'code-studio']));
    const published: string[][] = [];
    await refreshAccountModules(student, () => student, async () => {
      if (!status) throw new Error('offline');
      return new Response('', { status });
    }, () => true, store, (keys) => published.push(keys));
    assert.deepEqual(published, []);
    assert.deepEqual(cachedAccountModules(student, store), ['learn', 'code-studio']);
    assert.equal(cachedAccountModules(other, store), null);
  }
});

test('explicit denial and malformed success clear that account cache and hide modules', async () => {
  for (const response of [new Response('', { status: 401 }), new Response('', { status: 403 }), new Response('', { status: 404 }), new Response('invalid JSON'), Response.json([{ key: 'bad key!' }]), Response.json({})]) {
    const store = storage();
    store.setItem(moduleCacheName(student)!, JSON.stringify(['learn', 'code-studio']));
    store.setItem(moduleCacheName(other)!, JSON.stringify(['learn']));
    const published: Array<{ keys: string[]; known: boolean }> = [];
    await refreshAccountModules(student, () => student, async () => response, () => true, store, (keys, known) => published.push({ keys, known }));
    assert.deepEqual(published, [{ keys: [], known: false }]);
    assert.equal(cachedAccountModules(student, store), null);
    assert.deepEqual(cachedAccountModules(other, store), ['learn']);
  }
});

test('admin invalidation clears only versioned module caches', () => {
  const store = storage();
  store.setItem(moduleCacheName(student)!, '[]');
  store.setItem(moduleCacheName(other)!, '[]');
  store.setItem('desloop.modules', 'legacy');
  store.setItem('other', 'data');
  clearAccountModuleCaches(store);
  assert.equal(store.getItem(moduleCacheName(student)!), null);
  assert.equal(store.getItem(moduleCacheName(other)!), null);
  assert.equal(store.getItem('desloop.modules'), 'legacy');
  assert.equal(store.getItem('other'), 'data');
});
