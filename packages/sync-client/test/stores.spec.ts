import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { IndexedDbStore, LocalRecord, MemoryStore, OutboxChange, SyncStore } from '../src';

const record = (id: string, over: Partial<LocalRecord> = {}): LocalRecord => ({
  entity: 'project',
  id,
  data: { name: id },
  deleted: false,
  serverVersion: null,
  version: 0,
  ...over,
});

const change = (changeId: string, id = changeId): OutboxChange => ({
  changeId,
  entity: 'project',
  op: 'upsert',
  id,
  baseVersion: 0,
  data: { name: id },
  clientUpdatedAt: '2026-12-10T08:00:00.000Z',
});

let dbCounter = 0;
const factories: Array<[string, () => SyncStore]> = [
  ['MemoryStore', () => new MemoryStore()],
  ['IndexedDbStore', () => new IndexedDbStore(`test-${++dbCounter}`, new IDBFactory())],
];

describe.each(factories)('%s', (_name, make) => {
  let store: SyncStore;
  beforeEach(() => {
    store = make();
  });

  it('stores, reads, lists by entity and deletes records', async () => {
    await store.putRecord(record('a'));
    await store.putRecord(record('b', { entity: 'lesson_progress' }));
    await store.putRecord(record('c'));

    expect((await store.getRecord('project', 'a'))?.data.name).toBe('a');
    expect(await store.getRecord('project', 'missing')).toBeUndefined();
    expect((await store.listRecords('project')).map((r) => r.id).sort()).toEqual(['a', 'c']);
    expect((await store.listRecords('lesson_progress')).map((r) => r.id)).toEqual(['b']);

    await store.deleteRecord('project', 'a');
    expect(await store.getRecord('project', 'a')).toBeUndefined();
  });

  it('overwrites a record with the same key', async () => {
    await store.putRecord(record('a', { version: 1 }));
    await store.putRecord(record('a', { version: 2 }));
    expect(await store.listRecords('project')).toHaveLength(1);
    expect((await store.getRecord('project', 'a'))?.version).toBe(2);
  });

  it('writes a record and its change together', async () => {
    await store.putRecordAndEnqueue(record('a'), change('c1', 'a'));
    expect(await store.getRecord('project', 'a')).toEqual(record('a'));
    expect(await store.outbox(10)).toEqual([change('c1', 'a')]);
  });

  it('does not update the record if adding the queued change fails', async () => {
    await store.putRecord(record('a', { version: 1 }));
    await store.enqueue(change('duplicate'));
    await expect(store.putRecordAndEnqueue(record('a', { version: 2 }), change('duplicate', 'a'))).rejects.toBeDefined();
    expect((await store.getRecord('project', 'a'))?.version).toBe(1);
    expect(await store.outbox(10)).toEqual([change('duplicate')]);
  });

  it('rolls back if the queued change cannot be cloned', async () => {
    const invalid = change('bad', 'a');
    invalid.data = { value: () => 'cannot be cloned' };
    await expect(store.putRecordAndEnqueue(record('a'), invalid)).rejects.toBeDefined();
    expect(await store.getRecord('project', 'a')).toBeUndefined();
    expect(await store.outboxSize()).toBe(0);
  });

  it('serializes concurrent progress saves and keeps a single monotonic record', async () => {
    const input = { lessonId: 'html-1', clientUpdatedAt: '2026-12-10T08:00:00.000Z' };
    await Promise.all([
      store.mutateProgress({ ...input, recordId: 'p1', changeId: 'c1', furthestStep: 7, completed: false }),
      store.mutateProgress({ ...input, recordId: 'p2', changeId: 'c2', furthestStep: 2, completed: true }),
      store.mutateProgress({ ...input, recordId: 'p3', changeId: 'c3', furthestStep: 3, completed: false }),
    ]);
    const rows = await store.listRecords('lesson_progress');
    expect(rows).toHaveLength(1);
    expect(rows[0].data).toEqual({ lessonId: 'html-1', furthestStep: 7, completed: true });
    const queued = await store.outbox(10);
    expect(queued.every((c) => c.id === rows[0].id)).toBe(true);
    expect(queued[queued.length - 1].data).toEqual(rows[0].data);
  });

  it.each([false, true])('merges pulled progress with a concurrent local save (pull first: %s)', async (pullFirst) => {
    const initial = { lessonId: 'html-1', recordId: 'p1', changeId: 'c1', clientUpdatedAt: '2026-12-10T08:00:00.000Z', furthestStep: 1, completed: false };
    await store.mutateProgress(initial);
    const remote = record('p1', { entity: 'lesson_progress', serverVersion: 8, version: 2, data: { lessonId: 'html-1', furthestStep: 3, completed: false } });
    const save = () => store.mutateProgress({ ...initial, changeId: 'c2', furthestStep: 9, completed: true });
    const pull = () => store.applyPulledProgress(remote);
    await Promise.all(pullFirst ? [pull(), save()] : [save(), pull()]);
    expect(await store.getRecord('lesson_progress', 'p1')).toMatchObject({
      serverVersion: 8, version: 2, data: { lessonId: 'html-1', furthestStep: 9, completed: true },
    });
    expect((await store.outbox(10)).at(-1)?.data).toMatchObject({ furthestStep: 9, completed: true });
  });

  it('updates server metadata without overwriting a concurrent local project edit', async () => {
    const time = '2026-12-10T08:00:00.000Z';
    await store.mutateProject({ op: 'upsert', id: 'p', name: 'old', files: { a: 'old' }, changeId: 'c1', clientUpdatedAt: time });
    await Promise.all([
      store.mutateProject({ op: 'upsert', id: 'p', name: 'new', files: { a: 'new' }, changeId: 'c2', clientUpdatedAt: time }),
      store.updateRecordVersion('project', 'p', 10, 3),
    ]);
    expect(await store.getRecord('project', 'p')).toMatchObject({ serverVersion: 10, version: 3, data: { name: 'new', files: { a: 'new' } } });
    await store.updateRecordVersion('project', 'p', 9, 2);
    expect(await store.getRecord('project', 'p')).toMatchObject({ serverVersion: 10, version: 3 });
  });

  it('does not create a missing record when updating server metadata', async () => {
    await store.updateRecordVersion('project', 'missing', 10, 3);
    expect(await store.getRecord('project', 'missing')).toBeUndefined();
  });

  it('rolls back a progress update if its queue entry fails', async () => {
    const input = { lessonId: 'html-1', recordId: 'p1', clientUpdatedAt: '2026-12-10T08:00:00.000Z' };
    await store.mutateProgress({ ...input, changeId: 'c1', furthestStep: 1, completed: false });
    await store.enqueue(change('taken', 'other'));
    const before = await store.listRecords('lesson_progress');
    const queue = await store.outbox(10);
    await expect(store.mutateProgress({ ...input, changeId: 'taken', furthestStep: 9, completed: true })).rejects.toBeDefined();
    expect(await store.listRecords('lesson_progress')).toEqual(before);
    expect(await store.outbox(10)).toEqual(queue);
  });

  it('defers pulled projects with queued edits or deletes, without changing local data', async () => {
    const time = '2026-12-10T08:00:00.000Z';
    await store.putRecord(record('p', { serverVersion: 2, version: 1, data: { name: 'old', files: {} } }));
    await store.mutateProject({ op: 'upsert', id: 'p', name: 'local', files: { a: 'local' }, changeId: 'c1', clientUpdatedAt: time });
    const remote = record('p', { serverVersion: 5, version: 2, data: { name: 'remote', files: { a: 'remote' } } });
    expect(await store.applyPulledProject(remote)).toBe(false);
    expect((await store.getRecord('project', 'p'))?.data.name).toBe('local');
    await store.mutateProject({ op: 'delete', id: 'p', changeId: 'c2', clientUpdatedAt: time });
    expect(await store.applyPulledProject(remote)).toBe(false);
    expect(await store.getRecord('project', 'p')).toMatchObject({ deleted: true });
    await store.removeFromOutbox(['c2']);
    expect(await store.applyPulledProject(remote)).toBe(true);
    expect(await store.getRecord('project', 'p')).toEqual(remote);
  });

  it('applies a project pull when queued changes belong to another project', async () => {
    await store.enqueue(change('other', 'other'));
    const remote = record('p', { serverVersion: 7 });
    expect(await store.applyPulledProject(remote)).toBe(true);
    expect(await store.getRecord('project', 'p')).toEqual(remote);
    expect(await store.outboxSize()).toBe(1);
  });

  it.each([true, false])('preserves local work when project pull and edit overlap (pull first: %s)', async (pullFirst) => {
    const time = '2026-12-10T08:00:00.000Z';
    await store.putRecord(record('p', { serverVersion: 1, version: 1, data: { name: 'old', files: {} } }));
    const remote = record('p', { serverVersion: 2, version: 2, data: { name: 'remote', files: {} } });
    const pull = () => store.applyPulledProject(remote);
    const edit = () => store.mutateProject({ op: 'upsert', id: 'p', name: 'local', files: { a: 'new' }, changeId: 'c1', clientUpdatedAt: time });
    const results = await Promise.all(pullFirst ? [pull(), edit()] : [edit(), pull()]);
    expect(await store.getRecord('project', 'p')).toMatchObject({ data: { name: 'local', files: { a: 'new' } } });
    expect(await store.outboxSize()).toBe(1);
    expect(results[pullFirst ? 0 : 1]).toBe(pullFirst);
  });

  it('atomically replaces project edits while preserving other queued work', async () => {
    await store.enqueue(change('other', 'other'));
    await store.mutateProject({ op: 'upsert', id: 'a', name: 'First', files: { 'index.html': 'one' }, changeId: 'c1', clientUpdatedAt: '2026-12-10T08:00:00.000Z' });
    await store.mutateProject({ op: 'upsert', id: 'a', name: 'Second', files: { 'index.html': 'two' }, changeId: 'c2', clientUpdatedAt: '2026-12-10T08:01:00.000Z' });
    expect((await store.getRecord('project', 'a'))?.data).toMatchObject({ name: 'Second', files: { 'index.html': 'two' } });
    expect((await store.outbox(10)).map((c) => c.changeId)).toEqual(['other', 'c2']);
  });

  it('serializes concurrent edits without leaving multiple pending versions', async () => {
    const time = '2026-12-10T08:00:00.000Z';
    await Promise.all([
      store.mutateProject({ op: 'upsert', id: 'a', name: 'One', files: { a: 'one' }, changeId: 'first', clientUpdatedAt: time }),
      store.mutateProject({ op: 'upsert', id: 'a', name: 'Two', files: { a: 'two' }, changeId: 'second', clientUpdatedAt: time }),
    ]);
    const pending = (await store.outbox(10)).filter((c) => c.entity === 'project' && c.id === 'a');
    expect(pending).toHaveLength(1);
    expect(pending[0].data?.name).toEqual((await store.getRecord('project', 'a'))?.data.name);
  });

  it('rolls back record and outbox if a project replacement fails', async () => {
    await store.mutateProject({ op: 'upsert', id: 'a', name: 'First', files: { a: 'one' }, changeId: 'c1', clientUpdatedAt: '2026-12-10T08:00:00.000Z' });
    await store.enqueue(change('taken', 'other'));
    const beforeRecord = await store.getRecord('project', 'a');
    const beforeQueue = await store.outbox(10);
    await expect(store.mutateProject({ op: 'upsert', id: 'a', name: 'Second', files: { a: 'two' }, changeId: 'taken', clientUpdatedAt: '2026-12-10T08:01:00.000Z' })).rejects.toBeDefined();
    expect(await store.getRecord('project', 'a')).toEqual(beforeRecord);
    expect(await store.outbox(10)).toEqual(beforeQueue);
  });

  it('preserves a synced project and its pending edit if its deletion cannot be queued', async () => {
    await store.putRecord(record('b', { serverVersion: 9, version: 3 }));
    await store.enqueue(change('edit-b', 'b'));
    await store.enqueue(change('taken', 'other'));
    const beforeRecord = await store.getRecord('project', 'b');
    const beforeQueue = await store.outbox(10);
    await expect(store.mutateProject({ op: 'delete', id: 'b', changeId: 'taken', clientUpdatedAt: '2026-12-10T08:02:00.000Z' })).rejects.toBeDefined();
    expect(await store.getRecord('project', 'b')).toEqual(beforeRecord);
    expect(await store.outbox(10)).toEqual(beforeQueue);
  });

  it('atomically removes unsynced projects or queues tombstones for synced projects', async () => {
    await store.mutateProject({ op: 'upsert', id: 'a', name: 'Scratch', files: {}, changeId: 'c1', clientUpdatedAt: '2026-12-10T08:00:00.000Z' });
    await store.mutateProject({ op: 'delete', id: 'a', changeId: 'c2', clientUpdatedAt: '2026-12-10T08:01:00.000Z' });
    expect(await store.getRecord('project', 'a')).toBeUndefined();
    expect(await store.outboxSize()).toBe(0);

    await store.putRecord(record('b', { serverVersion: 9, version: 3 }));
    await store.mutateProject({ op: 'delete', id: 'b', changeId: 'c3', clientUpdatedAt: '2026-12-10T08:02:00.000Z' });
    expect(await store.getRecord('project', 'b')).toMatchObject({ deleted: true, version: 3 });
    expect(await store.outbox(10)).toMatchObject([{ id: 'b', op: 'delete', baseVersion: 3, changeId: 'c3' }]);
  });

  it('keeps the outbox in the order changes were queued', async () => {
    for (const id of ['c1', 'c2', 'c3', 'c4']) await store.enqueue(change(id));
    expect((await store.outbox(10)).map((c) => c.changeId)).toEqual(['c1', 'c2', 'c3', 'c4']);
    expect((await store.outbox(2)).map((c) => c.changeId)).toEqual(['c1', 'c2']);
    expect(await store.outboxSize()).toBe(4);
  });

  it('does not leak storage bookkeeping fields into outbox changes', async () => {
    await store.enqueue(change('c1'));
    const [out] = await store.outbox(1);
    expect(out).toEqual(change('c1'));
  });

  it('removes only the named changes and ignores unknown ids', async () => {
    for (const id of ['c1', 'c2', 'c3']) await store.enqueue(change(id));
    await store.removeFromOutbox(['c2', 'not-there']);
    expect((await store.outbox(10)).map((c) => c.changeId)).toEqual(['c1', 'c3']);
    await store.removeFromOutbox([]);
    expect(await store.outboxSize()).toBe(2);
  });

  it('records conflict notices idempotently and dismisses only selected notices', async () => {
    const a = { changeId: 'c1', entity: 'project' as const, id: 'p1', conflictId: 'copy', at: '2026-12-10T08:00:00.000Z' };
    const b = { changeId: 'c2', entity: 'project' as const, id: 'p2', reason: 'edited_since', at: '2026-12-10T08:00:00.000Z' };
    await Promise.all([store.addConflictNotice(a), store.addConflictNotice(b), store.addConflictNotice(a)]);
    expect(await store.getMeta('conflict-notices')).toEqual([a, b]);
    await store.dismissConflictNotices(['c1', 'missing']);
    expect(await store.getMeta('conflict-notices')).toEqual([b]);
  });

  it('reads back meta values and returns undefined for missing keys', async () => {
    expect(await store.getMeta('cursor')).toBeUndefined();
    await store.setMeta('cursor', 42);
    await store.setMeta('list', [1, { a: 2 }]);
    expect(await store.getMeta('cursor')).toBe(42);
    expect(await store.getMeta('list')).toEqual([1, { a: 2 }]);
  });
});

describe('IndexedDbStore persistence', () => {
  it('persists conflict notices across connections and reopening', async () => {
    const factory = new IDBFactory();
    const first = new IndexedDbStore('conflicts', factory);
    const second = new IndexedDbStore('conflicts', factory);
    const a = { changeId: 'c1', entity: 'project' as const, id: 'p1', conflictId: 'copy', at: '2026-12-10T08:00:00.000Z' };
    const b = { changeId: 'c2', entity: 'project' as const, id: 'p2', reason: 'edited_since', at: '2026-12-10T08:00:00.000Z' };
    await Promise.all([first.addConflictNotice(a), second.addConflictNotice(b)]);
    await first.close();
    await second.close();
    const reopened = new IndexedDbStore('conflicts', factory);
    expect(await reopened.getMeta('conflict-notices')).toEqual([a, b]);
    await reopened.dismissConflictNotices(['c1']);
    expect(await reopened.getMeta('conflict-notices')).toEqual([b]);
    await reopened.close();
  });

  it('serializes progress across separate connections to the same database', async () => {
    const factory = new IDBFactory();
    const first = new IndexedDbStore('shared-progress', factory);
    const second = new IndexedDbStore('shared-progress', factory);
    const base = { lessonId: 'html-1', clientUpdatedAt: '2026-12-10T08:00:00.000Z' };
    await Promise.all([
      first.mutateProgress({ ...base, recordId: 'p1', changeId: 'c1', furthestStep: 8, completed: false }),
      second.mutateProgress({ ...base, recordId: 'p2', changeId: 'c2', furthestStep: 2, completed: true }),
    ]);
    const rows = await first.listRecords('lesson_progress');
    expect(rows).toHaveLength(1);
    expect(rows[0].data).toEqual({ lessonId: 'html-1', furthestStep: 8, completed: true });
    expect((await second.outbox(10)).every((c) => c.id === rows[0].id)).toBe(true);
    await first.close();
    await second.close();
  });

  it('does not overwrite pending project edits from another database connection', async () => {
    const factory = new IDBFactory();
    const first = new IndexedDbStore('shared-project-pull', factory);
    const second = new IndexedDbStore('shared-project-pull', factory);
    await first.putRecord(record('p', { serverVersion: 1, version: 1, data: { name: 'old', files: {} } }));
    await second.mutateProject({ op: 'upsert', id: 'p', name: 'local', files: { a: 'new' }, changeId: 'c1', clientUpdatedAt: '2026-12-10T08:00:00.000Z' });
    expect(await first.applyPulledProject(record('p', { serverVersion: 2, data: { name: 'remote', files: {} } }))).toBe(false);
    expect((await first.getRecord('project', 'p'))?.data.name).toBe('local');
    await first.close();
    await second.close();
  });

  it('serializes a pulled update and a local save across two connections', async () => {
    const factory = new IDBFactory();
    const first = new IndexedDbStore('shared-pull-progress', factory);
    const second = new IndexedDbStore('shared-pull-progress', factory);
    const base = { lessonId: 'html-1', recordId: 'p1', changeId: 'c1', clientUpdatedAt: '2026-12-10T08:00:00.000Z', furthestStep: 1, completed: false };
    await first.mutateProgress(base);
    await Promise.all([
      first.applyPulledProgress(record('p1', { entity: 'lesson_progress', serverVersion: 8, version: 2, data: { lessonId: 'html-1', furthestStep: 3, completed: false } })),
      second.mutateProgress({ ...base, changeId: 'c2', furthestStep: 9, completed: true }),
    ]);
    expect(await first.getRecord('lesson_progress', 'p1')).toMatchObject({ serverVersion: 8, data: { furthestStep: 9, completed: true } });
    await first.close();
    await second.close();
  });

  it('keeps records, queued changes and meta after the connection is closed and reopened', async () => {
    const factory = new IDBFactory();
    const first = new IndexedDbStore('persist', factory);
    await first.putRecord(record('kept', { version: 3 }));
    await first.enqueue(change('pending-1'));
    await first.enqueue(change('pending-2'));
    await first.setMeta('cursor', 17);
    await first.close();

    const reopened = new IndexedDbStore('persist', factory);
    expect((await reopened.getRecord('project', 'kept'))?.version).toBe(3);
    expect((await reopened.outbox(10)).map((c) => c.changeId)).toEqual(['pending-1', 'pending-2']);
    expect(await reopened.getMeta('cursor')).toBe(17);
  });

  it('keeps the queue order after reopening and queueing more', async () => {
    const factory = new IDBFactory();
    const a = new IndexedDbStore('order', factory);
    await a.enqueue(change('c1'));
    await a.close();
    const b = new IndexedDbStore('order', factory);
    await b.enqueue(change('c2'));
    expect((await b.outbox(10)).map((c) => c.changeId)).toEqual(['c1', 'c2']);
  });
});
