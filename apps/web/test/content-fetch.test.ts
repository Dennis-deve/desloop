import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { ContentRequestError, fetchContentJson } from '../lib/content-fetch.ts';

const url = 'https://api.example.invalid/content/lessons/example';

type SmallCache = Pick<Cache, 'match' | 'put'>;
function memoryCache(initial?: unknown) {
  let saved = initial === undefined ? undefined : Response.json(initial);
  let puts = 0;
  const cache = {
    async match() { return saved?.clone(); },
    async put(_url: unknown, response: Response) { saved = response.clone(); puts++; },
  } as unknown as SmallCache;
  return { cache, count: () => puts };
}
const offline = (async () => { throw new TypeError('network unavailable'); }) as typeof fetch;
const status = (code: number) => (async () => new Response('', { status: code })) as typeof fetch;

test('network content is returned and saved for offline use', async () => {
  const { cache, count } = memoryCache();
  const data = { title: 'HTML' };
  const online = (async (_url: unknown, init?: RequestInit) => {
    assert.equal((init?.headers as Record<string, string>).authorization, 'Bearer token');
    return Response.json(data);
  }) as typeof fetch;
  assert.deepEqual(await fetchContentJson(url, 'token', cache, online), data);
  assert.equal(count(), 1);
  assert.deepEqual(await fetchContentJson(url, 'token', cache, offline), data);
});

test('offline and temporary server failures may use a saved copy', async () => {
  const { cache } = memoryCache({ title: 'saved' });
  for (const fetcher of [offline, status(408), status(429), status(500), status(503)]) {
    assert.deepEqual(await fetchContentJson(url, 'token', cache, fetcher), { title: 'saved' });
  }
  await assert.rejects(fetchContentJson(url, 'token', null, offline), /offline-and-not-saved/);
});

test('authorization, lock, missing and other client errors never return a stale copy', async () => {
  const { cache } = memoryCache({ title: 'old' });
  for (const code of [400, 401, 403, 404]) {
    await assert.rejects(fetchContentJson(url, 'token', cache, status(code)),
      (err: unknown) => err instanceof ContentRequestError && err.status === code);
  }
});

test('a storage failure does not discard a successful network response', async () => {
  const cache = { async put() { throw new Error('storage full'); }, async match() { throw new Error('storage unavailable'); } } as unknown as SmallCache;
  const online = (async () => Response.json({ title: 'current' })) as typeof fetch;
  assert.deepEqual(await fetchContentJson(url, 'token', cache, online), { title: 'current' });
  await assert.rejects(fetchContentJson(url, 'token', cache, offline), /offline-and-not-saved/);
});

test('invalid JSON is not cached as a successful lesson', async () => {
  const { cache, count } = memoryCache();
  const invalid = (async () => new Response('not json', { status: 200 })) as typeof fetch;
  await assert.rejects(fetchContentJson(url, 'token', cache, invalid));
  assert.equal(count(), 0);
});
