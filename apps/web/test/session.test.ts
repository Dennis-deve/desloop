import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { getAccessToken, loadTokens, logout, saveTokens } from '../lib/session.ts';

const a = { accessToken: 'expired-a', refreshToken: 'refresh-a', role: 'student' as const };
const b = { accessToken: 'expired-b', refreshToken: 'refresh-b', role: 'parent' as const };
const renewed = { accessToken: 'renewed-a', refreshToken: 'renewed-refresh-a' };

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

test('refresh respects sign-out and session changes', async (t) => {
  const oldFetch = globalThis.fetch;
  const oldStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const data = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); },
  }});
  t.after(() => {
    globalThis.fetch = oldFetch;
    if (oldStorage) Object.defineProperty(globalThis, 'localStorage', oldStorage);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  });

  await t.test('late success cannot sign the user back in', async () => {
    saveTokens(a);
    const response = deferred<Response>();
    globalThis.fetch = (() => response.promise) as typeof fetch;
    const token = getAccessToken();
    logout();
    response.resolve(Response.json(renewed));
    assert.equal(await token, '');
    assert.equal(loadTokens(), null);
  });

  await t.test('late success or 401 cannot overwrite another account', async () => {
    for (const status of [200, 401]) {
      saveTokens(a);
      const response = deferred<Response>();
      globalThis.fetch = (() => response.promise) as typeof fetch;
      const token = getAccessToken();
      saveTokens(b);
      response.resolve(status === 200 ? Response.json(renewed) : new Response('', { status }));
      assert.equal(await token, '');
      assert.deepEqual(loadTokens(), b);
    }
  });

  await t.test('network errors return the old token only if the session is unchanged', async () => {
    saveTokens(a);
    let response = deferred<Response>();
    globalThis.fetch = (() => response.promise) as typeof fetch;
    let token = getAccessToken();
    response.reject(new Error('offline'));
    assert.equal(await token, a.accessToken);
    response = deferred<Response>();
    token = getAccessToken();
    logout();
    response.reject(new Error('offline'));
    assert.equal(await token, '');
  });

  await t.test('overlapping requests share a refresh but a new account gets its own', async () => {
    saveTokens(a);
    const first = deferred<Response>();
    const second = deferred<Response>();
    let calls = 0;
    globalThis.fetch = (() => (++calls === 1 ? first.promise : second.promise)) as typeof fetch;
    const a1 = getAccessToken();
    const a2 = getAccessToken();
    assert.equal(calls, 1);
    saveTokens(b);
    const b1 = getAccessToken();
    assert.equal(calls, 2);
    first.resolve(Response.json(renewed));
    assert.equal(await a1, '');
    assert.equal(await a2, '');
    const refreshedB = { accessToken: 'renewed-b', refreshToken: 'renewed-refresh-b' };
    second.resolve(Response.json(refreshedB));
    assert.equal(await b1, refreshedB.accessToken);
    assert.deepEqual(loadTokens(), { ...refreshedB, role: 'parent' });
  });

  await t.test('waits for the cross-tab lock and does not reuse a token rotated by another tab', async () => {
    saveTokens(a);
    const release = deferred<void>();
    const original = Object.getOwnPropertyDescriptor(globalThis.navigator, 'locks');
    let lockName = '';
    let calls = 0;
    Object.defineProperty(globalThis.navigator, 'locks', { configurable: true, value: {
      async request(name: string, options: { mode: string }, callback: () => Promise<unknown>) {
        lockName = name;
        assert.equal(options.mode, 'exclusive');
        await release.promise;
        return callback();
      },
    }});
    try {
      globalThis.fetch = (async () => { calls++; return Response.json(renewed); }) as typeof fetch;
      const token = getAccessToken();
      assert.equal(calls, 0);
      data.set('desloop.session', JSON.stringify({ ...renewed, role: 'student' }));
      release.resolve();
      assert.equal(await token, '');
      assert.equal(calls, 0);
      assert.equal(lockName, 'desloop-session-refresh-v1');
      assert.equal(loadTokens()?.accessToken, renewed.accessToken);
    } finally {
      if (original) Object.defineProperty(globalThis.navigator, 'locks', original);
      else Reflect.deleteProperty(globalThis.navigator, 'locks');
    }
  });

  await t.test('refreshes normally under the lock when the session is unchanged', async () => {
    saveTokens(a);
    const original = Object.getOwnPropertyDescriptor(globalThis.navigator, 'locks');
    let released = false;
    Object.defineProperty(globalThis.navigator, 'locks', { configurable: true, value: {
      async request(_name: string, _options: unknown, callback: () => Promise<unknown>) {
        try { return await callback(); } finally { released = true; }
      },
    }});
    try {
      globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
        assert.ok(init?.signal, 'refresh requests have a timeout');
        return Response.json(renewed);
      }) as typeof fetch;
      assert.equal(await getAccessToken(), renewed.accessToken);
      assert.equal(released, true);
      assert.equal(loadTokens()?.refreshToken, renewed.refreshToken);
    } finally {
      if (original) Object.defineProperty(globalThis.navigator, 'locks', original);
      else Reflect.deleteProperty(globalThis.navigator, 'locks');
    }
  });

  await t.test('rechecks sign-out while waiting for the cross-tab lock', async () => {
    saveTokens(a);
    const release = deferred<void>();
    const original = Object.getOwnPropertyDescriptor(globalThis.navigator, 'locks');
    let calls = 0;
    Object.defineProperty(globalThis.navigator, 'locks', { configurable: true, value: {
      async request(_name: string, _options: unknown, callback: () => Promise<unknown>) {
        await release.promise;
        return callback();
      },
    }});
    try {
      globalThis.fetch = (async () => { calls++; return Response.json(renewed); }) as typeof fetch;
      const token = getAccessToken();
      logout();
      release.resolve();
      assert.equal(await token, '');
      assert.equal(calls, 0);
      assert.equal(loadTokens(), null);
    } finally {
      if (original) Object.defineProperty(globalThis.navigator, 'locks', original);
      else Reflect.deleteProperty(globalThis.navigator, 'locks');
    }
  });

  await t.test('detects a different session written by another tab', async () => {
    saveTokens(a);
    const response = deferred<Response>();
    globalThis.fetch = (() => response.promise) as typeof fetch;
    const token = getAccessToken();
    data.set('desloop.session', JSON.stringify(b));
    response.resolve(Response.json(renewed));
    assert.equal(await token, '');
    assert.deepEqual(loadTokens(), b);
  });
});
