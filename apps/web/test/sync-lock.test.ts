import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { createSyncLock } from '../lib/sync-lock.ts';

test('uses an exclusive origin-wide browser lock for the shared database', async () => {
  let requested = '';
  let mode = '';
  const manager = {
    async request(name: string, options: { mode: string }, callback: () => Promise<unknown>) {
      requested = name;
      mode = options.mode;
      return callback();
    },
  } as unknown as Pick<LockManager, 'request'>;
  const result = await createSyncLock(manager)(async () => 'complete');
  assert.equal(result, 'complete');
  assert.equal(requested, 'desloop-sync-database-v1');
  assert.equal(mode, 'exclusive');
});

test('runs without a lock when the browser does not support Web Locks', async () => {
  assert.equal(await createSyncLock()(async () => 42), 42);
  await assert.rejects(createSyncLock()(async () => { throw new Error('offline'); }), /offline/);
});
