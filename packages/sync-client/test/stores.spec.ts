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

  it('reads back meta values and returns undefined for missing keys', async () => {
    expect(await store.getMeta('cursor')).toBeUndefined();
    await store.setMeta('cursor', 42);
    await store.setMeta('list', [1, { a: 2 }]);
    expect(await store.getMeta('cursor')).toBe(42);
    expect(await store.getMeta('list')).toEqual([1, { a: 2 }]);
  });
});

describe('IndexedDbStore persistence', () => {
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
