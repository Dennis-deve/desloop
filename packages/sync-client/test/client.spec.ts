import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import {
  AuthExpiredError,
  IndexedDbStore,
  MemoryStore,
  SyncClient,
  SyncStore,
} from '../src';
import { FakeTransport, sequentialUuid, serverChange } from './fakes';

async function setup(store: SyncStore = new MemoryStore()) {
  const transport = new FakeTransport();
  const client = await SyncClient.create({
    store,
    transport,
    uuid: sequentialUuid,
    now: () => '2026-12-10T08:00:00.000Z',
  });
  return { client, transport, store };
}

describe('writing while offline', () => {
  it('queues progress locally and never goes backwards', async () => {
    const { client, store } = await setup();
    expect(await client.recordProgress('html-1', 3)).toBe(true);
    expect(await client.recordProgress('html-1', 2)).toBe(false); // behind: nothing queued
    expect(await client.recordProgress('html-1', 3)).toBe(false); // same: nothing queued
    expect(await client.recordProgress('html-1', 5, true)).toBe(true);

    expect(await client.getProgress('html-1')).toEqual({ lessonId: 'html-1', furthestStep: 5, completed: true });
    expect(await store.outboxSize()).toBe(2);
  });

  it('keeps the furthest step and completion when progress saves overlap', async () => {
    const { client, store } = await setup();
    await Promise.all([
      client.recordProgress('html-1', 6),
      client.recordProgress('html-1', 2, true),
      client.recordProgress('html-1', 1),
    ]);
    expect(await client.getProgress('html-1')).toEqual({ lessonId: 'html-1', furthestStep: 6, completed: true });
    expect(await store.listRecords('lesson_progress')).toHaveLength(1);
  });

  it('keeps one local record per lesson, so the id stays stable between edits', async () => {
    const { client, store } = await setup();
    await client.recordProgress('html-1', 1);
    await client.recordProgress('html-1', 4);
    const ids = new Set((await store.outbox(10)).map((c) => c.id));
    expect(ids.size).toBe(1);
  });

  it('retries progress when the atomic local save fails', async () => {
    const store = new MemoryStore();
    const realSave = store.mutateProgress.bind(store);
    jest.spyOn(store, 'mutateProgress').mockRejectedValueOnce(new Error('storage unavailable')).mockImplementation(realSave);
    const { client } = await setup(store);
    await expect(client.recordProgress('html-1', 3)).rejects.toThrow('storage unavailable');
    expect(await client.getProgress('html-1')).toBeUndefined();
    expect(await client.pendingCount()).toBe(0);
    expect(await client.recordProgress('html-1', 3)).toBe(true);
    expect(await client.pendingCount()).toBe(1);
  });

  it('does not retain a quiz attempt when the local save fails', async () => {
    const store = new MemoryStore();
    jest.spyOn(store, 'putRecordAndEnqueue').mockRejectedValueOnce(new Error('storage unavailable'));
    const { client } = await setup(store);
    const attempt = { quizId: 'q1', score: 100, answers: ['a'] };
    await expect(client.recordQuizAttempt(attempt)).rejects.toThrow('storage unavailable');
    expect(await client.listQuizAttempts('q1')).toEqual([]);
    expect(await client.pendingCount()).toBe(0);
    await client.recordQuizAttempt(attempt);
    expect(await client.listQuizAttempts('q1')).toHaveLength(1);
    expect(await client.pendingCount()).toBe(1);
  });

  it('saves quiz attempts as separate records', async () => {
    const { client } = await setup();
    await client.recordQuizAttempt({ quizId: 'q1', score: 60, answers: ['a'] });
    await client.recordQuizAttempt({ quizId: 'q1', score: 90, answers: ['b'] });
    expect(await client.listQuizAttempts('q1')).toHaveLength(2);
    expect(await client.pendingCount()).toBe(2);
  });
});

describe('project edits', () => {
  it('collapses several offline edits into one change that keeps the original base version', async () => {
    const { client, store, transport } = await setup();
    const id = await client.saveProject({ name: 'Site', files: { 'index.html': 'v1' } });
    await client.sync(); // created on the server, version 1
    expect(transport.pushCalls[0][0].baseVersion).toBe(0);

    await client.saveProject({ id, name: 'Site', files: { 'index.html': 'v2' } });
    await client.saveProject({ id, name: 'Site', files: { 'index.html': 'v3' } });
    await client.saveProject({ id, name: 'Site renamed', files: { 'index.html': 'v4' } });

    const queued = await store.outbox(10);
    expect(queued).toHaveLength(1);
    expect(queued[0].baseVersion).toBe(1);
    expect(queued[0].data).toEqual({ name: 'Site renamed', files: { 'index.html': 'v4' } });
  });

  it('gives a replacement edit a new change id', async () => {
    const { client, store } = await setup();
    const id = await client.saveProject({ name: 'Site', files: { a: '1' } });
    const first = (await store.outbox(1))[0].changeId;
    await client.saveProject({ id, name: 'Site', files: { a: '2' } });
    expect((await store.outbox(1))[0].changeId).not.toBe(first);
  });

  it('forgets a project that was created and deleted before it ever synced', async () => {
    const { client, store } = await setup();
    const id = await client.saveProject({ name: 'Scratch', files: { a: '1' } });
    await client.deleteProject(id);
    expect(await store.outboxSize()).toBe(0);
    expect(await client.listProjects()).toEqual([]);
  });

  it('queues a delete for a project the server already has, and hides it locally', async () => {
    const { client, store, transport } = await setup();
    const id = await client.saveProject({ name: 'Old', files: { a: '1' } });
    await client.sync();
    transport.pushCalls.length = 0;

    await client.deleteProject(id);
    expect(await client.listProjects()).toEqual([]);
    const [queued] = await store.outbox(10);
    expect(queued).toMatchObject({ op: 'delete', id, baseVersion: 1 });
  });

  it('keeps a conflict notice when the pull fails after a successful push', async () => {
    const store = new MemoryStore();
    const { client, transport } = await setup(store);
    const id = await client.saveProject({ name: 'Site', files: { a: 'local' } });
    const changeId = (await store.outbox(1))[0].changeId;
    transport.onPush = (changes) => changes.map((c) => ({ changeId: c.changeId, status: 'conflict', id: c.id, conflictId: 'copy-1', version: 2, serverVersion: 50 }));
    jest.spyOn(transport, 'pull').mockRejectedValueOnce(new Error('connection lost'));
    await expect(client.sync()).rejects.toThrow('connection lost');
    expect(await client.pendingCount()).toBe(0);
    expect(await client.conflictNotices()).toEqual([expect.objectContaining({ changeId, id, conflictId: 'copy-1' })]);
    await client.dismissConflictNotices([changeId]);
    expect(await client.conflictNotices()).toEqual([]);
  });

  it('keeps a notice from a duplicate response after the first conflict response is lost', async () => {
    const store = new MemoryStore();
    const { client, transport } = await setup(store);
    const id = await client.saveProject({ name: 'Site', files: { a: 'local' } });
    const push = transport.push.bind(transport);
    let attempts = 0;
    transport.onPush = (changes) => changes.map((c) => ({ changeId: c.changeId, status: 'duplicate', id: c.id, conflictId: 'copy-1', version: 2, serverVersion: 50 }));
    transport.push = async (deviceId, changes) => {
      attempts++;
      if (attempts === 1) throw new Error('response lost');
      return push(deviceId, changes);
    };
    await expect(client.sync()).rejects.toThrow('response lost');
    const report = await client.sync();
    expect(report.conflicts).toEqual([expect.objectContaining({ id, conflictId: 'copy-1' })]);
    expect(await client.conflictNotices()).toEqual([expect.objectContaining({ id, conflictId: 'copy-1' })]);
    expect((await store.getRecord('project', id))?.serverVersion).toBeNull();
  });

  it('leaves a change queued when storing the conflict notice fails, then recognizes a duplicate delete conflict', async () => {
    const store = new MemoryStore();
    const { client, transport } = await setup(store);
    await store.putRecord({ entity: 'project', id: 'p1', data: { name: 'Site', files: {} }, deleted: false, version: 1, serverVersion: 1 });
    await client.deleteProject('p1');
    const write = store.addConflictNotice.bind(store);
    jest.spyOn(store, 'addConflictNotice').mockRejectedValueOnce(new Error('storage full')).mockImplementation(write);
    let attempts = 0;
    transport.onPush = (changes) => changes.map((c) => ({ changeId: c.changeId, status: ++attempts === 1 ? 'conflict' : 'duplicate', id: c.id, reason: 'edited_since', version: 2, serverVersion: 10 }));
    await expect(client.sync()).rejects.toThrow('storage full');
    expect(await client.pendingCount()).toBe(1);
    await client.sync();
    expect(await client.pendingCount()).toBe(0);
    expect(await client.conflictNotices()).toEqual([expect.objectContaining({ id: 'p1', reason: 'edited_since' })]);
  });

  it('shows the server’s version of a conflicted project and its conflict copy after syncing', async () => {
    const { client, transport } = await setup();
    const id = await client.saveProject({ name: 'Site', files: { a: 'phone edit' } });

    transport.onPush = (changes) =>
      changes.map((c) => ({
        changeId: c.changeId,
        status: 'conflict',
        id: c.id,
        conflictId: 'copy-1',
        version: 2,
        serverVersion: 50,
      }));
    transport.pullPages = [
      {
        changes: [
          serverChange({ entity: 'project', id, serverVersion: 40, data: { name: 'Site', files: { a: 'laptop edit' }, version: 2 } }),
          serverChange({
            entity: 'project',
            id: 'copy-1',
            serverVersion: 50,
            data: { name: 'Site (conflict copy)', files: { a: 'phone edit' }, version: 1, conflictOf: id },
          }),
        ],
        nextSince: 50,
        hasMore: false,
      },
    ];

    const report = await client.sync();
    expect(report.conflicts).toEqual([{ entity: 'project', id, conflictId: 'copy-1', reason: undefined }]);

    const projects = await client.listProjects();
    expect(projects.map((p) => p.data.files.a).sort()).toEqual(['laptop edit', 'phone edit']);
    expect(projects.find((p) => p.id === 'copy-1')?.data.conflictOf).toBe(id);
  });
});

describe('syncing', () => {
  it('shares one in-flight sync across overlapping requests in the same client', async () => {
    const { client, transport } = await setup();
    await client.recordProgress('html-1', 3);
    let release!: () => void;
    let started!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const entered = new Promise<void>((resolve) => { started = resolve; });
    const push = transport.push.bind(transport);
    let pushCount = 0;
    transport.push = async (deviceId, changes) => {
      pushCount++;
      started();
      await gate;
      return push(deviceId, changes);
    };

    const first = client.sync();
    await entered;
    const second = client.sync();
    const third = client.trySync();
    release();
    const [a, b, c] = await Promise.all([first, second, third]);
    expect(pushCount).toBe(1);
    expect(transport.pullCalls).toEqual([0]);
    expect(a).toEqual(b);
    expect(c).toEqual({ ok: true, report: a });
    expect(await client.pendingCount()).toBe(0);
  });

  it('serializes two clients that share a store and a cross-client lock', async () => {
    const store = new MemoryStore();
    let tail: Promise<unknown> = Promise.resolve();
    const withSyncLock = <T>(work: () => Promise<T>): Promise<T> => {
      const next = tail.then(work);
      tail = next.then(() => undefined, () => undefined);
      return next;
    };
    const t1 = new FakeTransport();
    const t2 = new FakeTransport();
    const first = await SyncClient.create({ store, transport: t1, uuid: sequentialUuid, withSyncLock });
    const second = await SyncClient.create({ store, transport: t2, uuid: sequentialUuid, withSyncLock });
    await first.recordProgress('html-1', 3);
    let release!: () => void;
    let started!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const entered = new Promise<void>((resolve) => { started = resolve; });
    const push = t1.push.bind(t1);
    t1.push = async (deviceId, changes) => { started(); await gate; return push(deviceId, changes); };
    const a = first.sync();
    await entered;
    const b = second.sync();
    release();
    await Promise.all([a, b]);
    expect(t1.pushCalls).toHaveLength(1);
    expect(t2.pushCalls).toHaveLength(0);
    expect(await first.pendingCount()).toBe(0);
  });

  it('allows a waiting client to retry after the lock holder fails', async () => {
    const store = new MemoryStore();
    let tail: Promise<unknown> = Promise.resolve();
    const withSyncLock = <T>(work: () => Promise<T>): Promise<T> => {
      const next = tail.then(work);
      tail = next.then(() => undefined, () => undefined);
      return next;
    };
    const t1 = new FakeTransport(); t1.online = false;
    const t2 = new FakeTransport();
    const first = await SyncClient.create({ store, transport: t1, uuid: sequentialUuid, withSyncLock });
    const second = await SyncClient.create({ store, transport: t2, uuid: sequentialUuid, withSyncLock });
    await first.recordProgress('html-1', 3);
    const [a, b] = await Promise.all([first.trySync(), second.trySync()]);
    expect(a).toEqual({ ok: false, offline: true });
    expect(b.ok).toBe(true);
    expect(t2.pushCalls).toHaveLength(1);
    expect(await first.pendingCount()).toBe(0);
  });

  it('clears the in-flight sync after failure so a later retry works', async () => {
    const { client, transport } = await setup();
    await client.recordProgress('html-1', 3);
    transport.online = false;
    const [a, b] = await Promise.all([client.trySync(), client.trySync()]);
    expect(a).toEqual({ ok: false, offline: true });
    expect(b).toEqual({ ok: false, offline: true });
    expect(await client.pendingCount()).toBe(1);
    transport.online = true;
    expect((await client.trySync()).ok).toBe(true);
    expect(await client.pendingCount()).toBe(0);
  });

  it('sends the outbox, empties it and stores the pull cursor', async () => {
    const { client, transport, store } = await setup();
    await client.recordProgress('html-1', 3);
    await client.recordProgress('css-1', 2);

    transport.pullPages = [{ changes: [], nextSince: 77, hasMore: false }];
    const report = await client.sync();

    expect(report.pushed.applied).toBe(2);
    expect(await client.pendingCount()).toBe(0);
    expect(await store.getMeta('cursor')).toBe(77);
    expect(transport.pullCalls).toEqual([0]);

    await client.sync();
    expect(transport.pullCalls).toEqual([0, 77]); // next pull starts where the last one ended
  });

  it('keeps everything queued while offline, then sends it all once back online', async () => {
    const { client, transport } = await setup();
    transport.online = false;
    await client.recordProgress('html-1', 3);
    await client.recordQuizAttempt({ quizId: 'q1', score: 70, answers: [] });

    expect(await client.trySync()).toEqual({ ok: false, offline: true });
    expect(await client.pendingCount()).toBe(2);

    transport.online = true;
    const result = await client.trySync();
    expect(result.ok).toBe(true);
    expect(await client.pendingCount()).toBe(0);
    expect(transport.pushCalls.flat().map((c) => c.entity).sort()).toEqual(['lesson_progress', 'quiz_attempt']);
  });

  it('resends the same change ids after a failed attempt', async () => {
    const { client, transport } = await setup();
    await client.recordProgress('html-1', 3);

    let attempts = 0;
    const real = transport.push.bind(transport);
    transport.push = async (deviceId, changes) => {
      attempts++;
      const result = await real(deviceId, changes);
      if (attempts === 1) throw new Error('response lost'); // server applied it, client never heard back
      return result;
    };

    await expect(client.sync()).rejects.toThrow('response lost');
    expect(await client.pendingCount()).toBe(1);
    await client.sync();

    const [firstTry, secondTry] = transport.pushCalls;
    expect(secondTry[0].changeId).toBe(firstTry[0].changeId);
    expect(await client.pendingCount()).toBe(0);
  });

  it('rethrows an expired sign-in so the app can refresh it, and keeps the outbox', async () => {
    const { client, transport } = await setup();
    await client.recordProgress('html-1', 3);
    transport.authOk = false;
    await expect(client.trySync()).rejects.toBeInstanceOf(AuthExpiredError);
    expect(await client.pendingCount()).toBe(1);
  });

  it('pulls every page until the server says there is no more', async () => {
    const { client, transport, store } = await setup();
    transport.pullPages = [
      { changes: [serverChange({ entity: 'lesson_progress', id: 'p1', serverVersion: 1, data: { lessonId: 'a', furthestStep: 1, completed: false, version: 1 } })], nextSince: 1, hasMore: true },
      { changes: [serverChange({ entity: 'lesson_progress', id: 'p2', serverVersion: 2, data: { lessonId: 'b', furthestStep: 2, completed: false, version: 1 } })], nextSince: 2, hasMore: true },
      { changes: [serverChange({ entity: 'lesson_progress', id: 'p3', serverVersion: 3, data: { lessonId: 'c', furthestStep: 3, completed: true, version: 1 } })], nextSince: 3, hasMore: false },
    ];
    const report = await client.sync();
    expect(report.pulled).toBe(3);
    expect(transport.pullCalls).toEqual([0, 1, 2]);
    expect(await store.getMeta('cursor')).toBe(3);
    expect(await client.getProgress('c')).toMatchObject({ furthestStep: 3, completed: true });
  });

  it('splits a large outbox into several pushes under the size limit', async () => {
    const { client, transport } = await setup();
    for (let i = 0; i < 5; i++) {
      await client.saveProject({ name: `P${i}`, files: { 'big.txt': 'x'.repeat(300_000) } });
    }
    await client.sync();
    expect(transport.pushCalls.length).toBeGreaterThan(1);
    for (const call of transport.pushCalls) expect(JSON.stringify(call).length).toBeLessThan(800_000);
    expect(transport.pushCalls.flat()).toHaveLength(5);
    expect(await client.pendingCount()).toBe(0);
  });

  it('still sends one change that is bigger than the size limit on its own', async () => {
    const { client, transport } = await setup();
    await client.saveProject({ name: 'Huge', files: { 'big.txt': 'x'.repeat(900_000) } });
    await client.sync();
    expect(transport.pushCalls).toHaveLength(1);
  });

  it('does not loop forever if the server answers none of the changes', async () => {
    const { client, transport } = await setup();
    await client.recordProgress('html-1', 3);
    transport.onPush = () => [];
    await client.sync();
    expect(transport.pushCalls).toHaveLength(1);
    expect(await client.pendingCount()).toBe(1);
  });

  it('keeps server-internal failures queued, acknowledges other results, and retries later with the same ID', async () => {
    const { client, transport, store } = await setup();
    await client.recordQuizAttempt({ quizId: 'q1', score: 10, answers: [] });
    await client.recordQuizAttempt({ quizId: 'q2', score: 20, answers: [] });
    await client.recordQuizAttempt({ quizId: 'q3', score: 30, answers: [] });
    const [retry, applied, rejected] = await store.outbox(10);
    transport.onPush = (changes) => changes.map((c) => c.changeId === retry.changeId
      ? { changeId: c.changeId, status: 'rejected', reason: 'error' }
      : c.changeId === rejected.changeId
        ? { changeId: c.changeId, status: 'rejected', reason: 'invalid' }
        : { changeId: c.changeId, status: 'applied', id: c.id, version: 1, serverVersion: 1 });
    const first = await client.sync();
    expect(first.retryable).toBe(1);
    expect(first.pushed.applied).toBe(1);
    expect(first.pushed.rejected).toBe(1);
    expect(transport.pushCalls).toHaveLength(1);
    expect(await store.outbox(10)).toEqual([retry]);
    expect((await client.rejectedChanges()).map((c) => c.changeId)).toEqual([rejected.changeId]);
    expect((await store.getRecord('quiz_attempt', applied.id))?.serverVersion).toBe(1);

    transport.onPush = (changes) => changes.map((c) => ({ changeId: c.changeId, status: 'applied', id: c.id, version: 1, serverVersion: 2 }));
    const second = await client.sync();
    expect(second.retryable).toBe(0);
    expect(transport.pushCalls[1]).toEqual([retry]);
    expect(await client.pendingCount()).toBe(0);
  });

  it('does not repeatedly push an error response in one sync', async () => {
    const { client, transport, store } = await setup();
    await client.recordProgress('html-1', 3);
    const original = await store.outbox(1);
    transport.onPush = (changes) => changes.map((c) => ({ changeId: c.changeId, status: 'rejected', reason: 'error' }));
    const report = await client.sync();
    expect(report.retryable).toBe(1);
    expect(transport.pushCalls).toHaveLength(1);
    expect(await store.outbox(1)).toEqual(original);
    expect(await client.rejectedChanges()).toEqual([]);
  });

  it('does not overwrite a project after an internal push error when pulling its server copy', async () => {
    const { client, transport, store } = await setup();
    await store.putRecord({ entity: 'project', id: 'p1', data: { name: 'old', files: {} }, deleted: false, version: 1, serverVersion: 1 });
    await client.saveProject({ id: 'p1', name: 'local', files: { a: 'new' } });
    await store.setMeta('cursor', 1);
    transport.onPush = (changes) => changes.map((c) => ({ changeId: c.changeId, status: 'rejected', reason: 'error' }));
    transport.pullPages = [{ changes: [serverChange({ entity: 'project', id: 'p1', serverVersion: 2, data: { name: 'server', files: {}, version: 2 } })], nextSince: 2, hasMore: false }];
    const report = await client.sync();
    expect(report.retryable).toBe(1);
    expect(report.deferred).toBe(true);
    expect(await store.getMeta('cursor')).toBe(1);
    expect((await client.listProjects())[0].data.name).toBe('local');
    expect(await client.pendingCount()).toBe(1);
  });

  it('removes a rejected change from the outbox and remembers why', async () => {
    const { client, transport } = await setup();
    await client.recordProgress('html-1', 3);
    transport.onPush = (changes) => changes.map((c) => ({ changeId: c.changeId, status: 'rejected', reason: 'invalid' }));
    const report = await client.sync();
    expect(report.pushed.rejected).toBe(1);
    expect(await client.pendingCount()).toBe(0);
    expect(await client.rejectedChanges()).toEqual([
      expect.objectContaining({ entity: 'lesson_progress', reason: 'invalid' }),
    ]);
  });
});

describe('reconciling with the server', () => {
  it('replaces the local progress record with the server’s canonical one when ids differ', async () => {
    const { client, transport, store } = await setup();
    await client.recordProgress('css-1', 4);
    const localId = (await store.outbox(1))[0].id;

    transport.onPush = (changes) =>
      changes.map((c) => ({ changeId: c.changeId, status: 'merged', id: 'server-id', version: 3, serverVersion: 9 }));
    transport.pullPages = [
      {
        changes: [serverChange({ entity: 'lesson_progress', id: 'server-id', serverVersion: 9, data: { lessonId: 'css-1', furthestStep: 6, completed: false, version: 3 } })],
        nextSince: 9,
        hasMore: false,
      },
    ];
    await client.sync();

    const records = await store.listRecords('lesson_progress');
    expect(records.map((r) => r.id)).toEqual(['server-id']);
    expect(await store.getRecord('lesson_progress', localId)).toBeUndefined();
    expect(await client.getProgress('css-1')).toMatchObject({ furthestStep: 6 });
  });

  it('never shows less progress than a change still waiting in the outbox', async () => {
    const { client, transport } = await setup();
    await client.recordProgress('js-1', 9);
    transport.online = false;
    await client.trySync();

    transport.online = true;
    transport.onPush = () => []; // nothing acknowledged
    transport.pullPages = [
      {
        changes: [serverChange({ entity: 'lesson_progress', id: 'x', serverVersion: 5, data: { lessonId: 'js-1', furthestStep: 4, completed: false, version: 1 } })],
        nextSince: 5,
        hasMore: false,
      },
    ];
    await client.sync();
    expect(await client.getProgress('js-1')).toMatchObject({ furthestStep: 9 });
  });

  it('preserves a newer local save made as a pulled update is applied', async () => {
    const store = new MemoryStore();
    const { client, transport } = await setup(store);
    await client.recordProgress('js-1', 1);
    const id = (await store.outbox(1))[0].id;
    transport.pullPages = [{
      changes: [serverChange({ entity: 'lesson_progress', id, serverVersion: 105, data: { lessonId: 'js-1', furthestStep: 2, completed: false, version: 2 } })],
      nextSince: 105, hasMore: false,
    }];
    const apply = store.applyPulledProgress.bind(store);
    jest.spyOn(store, 'applyPulledProgress').mockImplementationOnce(async (remote) => {
      await client.recordProgress('js-1', 9, true);
      await apply(remote);
    });
    await client.sync();
    expect(await client.getProgress('js-1')).toEqual({ lessonId: 'js-1', furthestStep: 9, completed: true });
    expect(await client.pendingCount()).toBe(1);
  });

  it('does not overwrite a newer edit while applying a push acknowledgement', async () => {
    const store = new MemoryStore();
    const { client, transport } = await setup(store);
    const id = await client.saveProject({ name: 'before', files: { a: 'old' } });
    const update = store.updateRecordVersion.bind(store);
    jest.spyOn(store, 'updateRecordVersion').mockImplementationOnce(async (...args) => {
      await client.saveProject({ id, name: 'after', files: { a: 'new' } });
      await update(...args);
    });
    // Stop before pull so this test isolates push acknowledgement from the still-open pull race.
    jest.spyOn(transport, 'pull').mockRejectedValueOnce(new Error('offline'));
    await expect(client.sync()).rejects.toThrow('offline');
    expect((await client.listProjects())[0].data).toMatchObject({ name: 'after', files: { a: 'new' } });
  });

  it('defers a project pull when a local edit appears during the request, then retries without advancing the cursor', async () => {
    const store = new MemoryStore();
    const { client, transport } = await setup(store);
    const id = 'project-1';
    await store.putRecord({ entity: 'project', id, deleted: false, serverVersion: 4, version: 1, data: { name: 'old', files: {} } });
    await store.setMeta('cursor', 4);
    const remote = serverChange({ entity: 'project', id, serverVersion: 6, data: { name: 'remote', files: { a: 'remote' }, version: 2 } });
    transport.pullPages = [{ changes: [remote], nextSince: 6, hasMore: false }];
    const pull = transport.pull.bind(transport);
    jest.spyOn(transport, 'pull').mockImplementationOnce(async (since) => {
      await client.saveProject({ id, name: 'local', files: { a: 'new' } });
      return pull(since);
    });
    const first = await client.sync();
    expect(first.deferred).toBe(true);
    expect(first.pulled).toBe(0);
    expect(await store.getMeta('cursor')).toBe(4);
    expect((await client.listProjects())[0].data.name).toBe('local');
    expect(await client.pendingCount()).toBe(1);

    transport.pullPages = [{ changes: [serverChange({ entity: 'project', id, serverVersion: 7, data: { name: 'local', files: { a: 'new' }, version: 2 } })], nextSince: 7, hasMore: false }];
    const second = await client.sync();
    expect(second.deferred).toBe(false);
    expect(await client.pendingCount()).toBe(0);
    expect(await store.getMeta('cursor')).toBe(7);
    expect(transport.pullCalls).toEqual([4, 4]);
    expect((await client.listProjects())[0].data.name).toBe('local');
  });

  it('records the server version after a push so later project edits use the right base', async () => {
    const { client, transport, store } = await setup();
    const id = await client.saveProject({ name: 'Site', files: { a: '1' } });
    transport.onPush = (changes) =>
      changes.map((c) => ({ changeId: c.changeId, status: 'applied', id: c.id, version: 7, serverVersion: 70 }));
    await client.sync();

    expect(await store.getRecord('project', id)).toMatchObject({ version: 7, serverVersion: 70 });
    await client.saveProject({ id, name: 'Site', files: { a: '2' } });
    expect((await store.outbox(1))[0].baseVersion).toBe(7);
  });
});

describe('with IndexedDB storage', () => {
  it('retains a server-error change across restart and retries it unchanged', async () => {
    const factory = new IDBFactory();
    const transport = new FakeTransport();
    const store = new IndexedDbStore('retry-error', factory);
    const first = await SyncClient.create({ store, transport, uuid: sequentialUuid });
    await first.recordQuizAttempt({ quizId: 'q1', score: 70, answers: ['a'] });
    const original = await store.outbox(10);
    transport.onPush = (changes) => changes.map((c) => ({ changeId: c.changeId, status: 'rejected', reason: 'error' }));
    expect((await first.sync()).retryable).toBe(1);
    await store.close();

    const reopened = new IndexedDbStore('retry-error', factory);
    const second = await SyncClient.create({ store: reopened, transport, uuid: sequentialUuid });
    expect(await reopened.outbox(10)).toEqual(original);
    transport.onPush = (changes) => changes.map((c) => ({ changeId: c.changeId, status: 'applied', id: c.id, serverVersion: 9, version: 1 }));
    await second.sync();
    expect(transport.pushCalls[1]).toEqual(original);
    expect(await second.pendingCount()).toBe(0);
    await reopened.close();
  });

  it('survives an app restart: queued work is still there and syncs afterwards', async () => {
    const factory = new IDBFactory();
    const transport = new FakeTransport();

    const store1 = new IndexedDbStore('app', factory);
    const first = await SyncClient.create({ store: store1, transport, uuid: sequentialUuid });
    await first.recordProgress('html-1', 4, true);
    await first.saveProject({ name: 'Offline site', files: { 'index.html': '<p>hi</p>' } });
    await store1.close(); // the learner closes the app without ever going online

    const store2 = new IndexedDbStore('app', factory);
    const second = await SyncClient.create({ store: store2, transport, uuid: sequentialUuid });
    expect(await second.pendingCount()).toBe(2);
    expect(await second.getProgress('html-1')).toMatchObject({ furthestStep: 4, completed: true });
    expect(await second.listProjects()).toHaveLength(1);

    await second.sync();
    expect(await second.pendingCount()).toBe(0);
    expect(transport.pushCalls.flat()).toHaveLength(2);
  });

  it('keeps the same device id across restarts', async () => {
    const factory = new IDBFactory();
    const a = new IndexedDbStore('dev', factory);
    await SyncClient.create({ store: a, transport: new FakeTransport() });
    const id1 = await a.getMeta('deviceId');
    await a.close();
    const b = new IndexedDbStore('dev', factory);
    await SyncClient.create({ store: b, transport: new FakeTransport() });
    expect(await b.getMeta('deviceId')).toBe(id1);
  });
});
