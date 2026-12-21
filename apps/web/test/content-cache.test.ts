import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { contentCacheName, openContentCache } from '../lib/content-cache.ts';
import { fetchContentJson } from '../lib/content-fetch.ts';

const alice = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const bob = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const jwt = (sub: unknown, typ = 'access') => `header.${Buffer.from(JSON.stringify({ sub, typ })).toString('base64url')}.signature`;
const url = 'https://api.example.invalid/content/lessons/1';
const offline = (async () => { throw new Error('offline'); }) as typeof fetch;

function storage() {
  const caches = new Map<string, Map<string, Response>>();
  return {
    caches,
    async open(name: string) {
      if (!caches.has(name)) caches.set(name, new Map());
      const cache = caches.get(name)!;
      return {
        async match(key: string) { return cache.get(key)?.clone(); },
        async put(key: string, value: Response) { cache.set(key, value.clone()); },
      } as unknown as Cache;
    },
  };
}

test('content cache namespaces use only valid access-token account IDs', () => {
  assert.equal(contentCacheName(jwt(alice)), `desloop-content-v2-${alice}`);
  assert.equal(contentCacheName(jwt(alice.toUpperCase())), `desloop-content-v2-${alice}`);
  for (const bad of ['', 'bad', 'a.?.b', jwt('not-a-uuid'), jwt(null), jwt(alice, 'mfa')]) {
    assert.equal(contentCacheName(bad), null);
  }
});

test('offline lessons cannot be loaded through another account or the old shared cache', async () => {
  const store = storage();
  const a = jwt(alice); const b = jwt(bob);
  const old = await store.open('desloop-content-v1');
  await old.put(url, Response.json({ title: 'legacy' }));
  const aCache = await openContentCache(a, store);
  await fetchContentJson(url, a, aCache, (async () => Response.json({ title: 'Alice lesson' })) as typeof fetch);
  const bCache = await openContentCache(b, store);
  await assert.rejects(fetchContentJson(url, b, bCache, offline), /offline-and-not-saved/);
  assert.deepEqual(await fetchContentJson(url, a, await openContentCache(a, store), offline), { title: 'Alice lesson' });
  assert.ok(store.caches.has('desloop-content-v1'), 'legacy data is retained, not assigned to an unknown user');
  assert.equal(await openContentCache('', store), null);
  await assert.rejects(fetchContentJson(url, '', await openContentCache('', store), offline), /offline-and-not-saved/);
});

test('unavailable cache storage and invalid identities fail closed without breaking network content', async () => {
  const failed = { async open() { throw new Error('storage unavailable'); } };
  assert.equal(await openContentCache(jwt(alice), failed), null);
  assert.equal(await openContentCache('bad', storage()), null);
  assert.deepEqual(await fetchContentJson(url, 'bad', null, (async () => Response.json({ title: 'online' })) as typeof fetch), { title: 'online' });
});
