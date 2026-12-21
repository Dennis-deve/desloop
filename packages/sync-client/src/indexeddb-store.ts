import { ConflictNotice, EntityType, LocalRecord, OutboxChange, ProgressMutation, ProjectMutation, SyncStore } from './types';
import { addNotice, CONFLICT_NOTICES_KEY, dismissNotices } from './conflict-notices';
import { planProjectMutation } from './project-mutation';
import { planProgressMutation } from './progress-mutation';
import { mergePulledProgress, mergeRecordVersion } from './record-reconcile';

const DB_VERSION = 1;

type StoredChange = OutboxChange & { seq?: number };

/**
 * Browser storage that survives closing the tab or restarting the phone. Holds the downloaded
 * records, the outbox of changes waiting to sync, and small bits of state such as the pull cursor.
 */
export class IndexedDbStore implements SyncStore {
  private readonly dbPromise: Promise<IDBDatabase>;

  constructor(name = 'desloop-sync', factory: IDBFactory = globalThis.indexedDB) {
    this.dbPromise = new Promise((resolve, reject) => {
      const req = factory.open(name, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        db.createObjectStore('records', { keyPath: ['entity', 'id'] });
        const outbox = db.createObjectStore('outbox', { keyPath: 'seq', autoIncrement: true });
        outbox.createIndex('changeId', 'changeId', { unique: true });
        db.createObjectStore('meta', { keyPath: 'key' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  /** Close the connection (tests reopen the same database to prove data persists). */
  async close(): Promise<void> {
    (await this.dbPromise).close();
  }

  private async tx(stores: string[], mode: IDBTransactionMode): Promise<IDBTransaction> {
    return (await this.dbPromise).transaction(stores, mode);
  }

  private wrap<T>(request: IDBRequest<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  private done(tx: IDBTransaction): Promise<void> {
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }

  async putRecord(record: LocalRecord): Promise<void> {
    const tx = await this.tx(['records'], 'readwrite');
    tx.objectStore('records').put(record);
    await this.done(tx);
  }

  async putRecordAndEnqueue(record: LocalRecord, change: OutboxChange): Promise<void> {
    const tx = await this.tx(['records', 'outbox'], 'readwrite');
    const finished = this.done(tx);
    try {
      tx.objectStore('records').put(record);
      tx.objectStore('outbox').add({ ...change });
    } catch (err) {
      // A synchronous error (for example an uncloneable value) must roll back the first write.
      tx.abort();
      await finished.catch(() => {});
      throw err;
    }
    await finished;
  }

  async mutateProgress(mutation: ProgressMutation): Promise<boolean> {
    const tx = await this.tx(['records', 'outbox'], 'readwrite');
    const records = tx.objectStore('records');
    return new Promise<boolean>((resolve, reject) => {
      let changed = false;
      let failure: unknown;
      tx.oncomplete = () => resolve(changed);
      tx.onabort = () => reject(failure ?? tx.error ?? new Error('Progress save aborted'));
      const range = IDBKeyRange.bound(['lesson_progress', ''], ['lesson_progress', '\uffff']);
      const request = records.getAll(range) as IDBRequest<LocalRecord[]>;
      request.onsuccess = () => {
        try {
          const existing = request.result.find((r) => !r.deleted && r.data.lessonId === mutation.lessonId);
          const plan = planProgressMutation(existing, mutation);
          if (!plan) return;
          records.put(plan.record);
          tx.objectStore('outbox').add(plan.change);
          changed = true;
        } catch (err) {
          failure = err;
          tx.abort();
        }
      };
    });
  }

  /** Read and modify a record inside one transaction so local edits cannot interleave. */
  private async updateRecord(entity: EntityType, id: string, update: (local: LocalRecord | undefined) => LocalRecord | undefined): Promise<void> {
    const tx = await this.tx(['records'], 'readwrite');
    const records = tx.objectStore('records');
    return new Promise<void>((resolve, reject) => {
      let failure: unknown;
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(failure ?? tx.error ?? new Error('Record update aborted'));
      const request = records.get([entity, id]) as IDBRequest<LocalRecord | undefined>;
      request.onsuccess = () => {
        try {
          const record = update(request.result);
          if (record) records.put(record);
        } catch (err) {
          failure = err;
          tx.abort();
        }
      };
    });
  }

  async applyPulledProgress(record: LocalRecord): Promise<void> {
    await this.updateRecord(record.entity, record.id, (local) => mergePulledProgress(local, record));
  }

  async applyPulledProject(record: LocalRecord): Promise<boolean> {
    const tx = await this.tx(['records', 'outbox'], 'readwrite');
    return new Promise<boolean>((resolve, reject) => {
      let applied = false;
      let failure: unknown;
      tx.oncomplete = () => resolve(applied);
      tx.onabort = () => reject(failure ?? tx.error ?? new Error('Project pull aborted'));
      const cursorRequest = tx.objectStore('outbox').openCursor();
      cursorRequest.onsuccess = () => {
        try {
          const cursor = cursorRequest.result;
          if (cursor) {
            const change = cursor.value as StoredChange;
            if (change.entity === 'project' && change.id === record.id) return;
            cursor.continue();
          } else {
            tx.objectStore('records').put(record);
            applied = true;
          }
        } catch (err) {
          failure = err;
          tx.abort();
        }
      };
    });
  }

  async updateRecordVersion(entity: EntityType, id: string, serverVersion: number, version?: number): Promise<void> {
    await this.updateRecord(entity, id, (local) => local && mergeRecordVersion(local, serverVersion, version));
  }

  async mutateProject(mutation: ProjectMutation): Promise<void> {
    const tx = await this.tx(['records', 'outbox'], 'readwrite');
    const records = tx.objectStore('records');
    const outbox = tx.objectStore('outbox');
    return new Promise<void>((resolve, reject) => {
      let failure: unknown;
      const abort = (err: unknown) => { failure = err; tx.abort(); };
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(failure ?? tx.error ?? new Error('Project save aborted'));

      const get = records.get(['project', mutation.id]) as IDBRequest<LocalRecord | undefined>;
      get.onsuccess = () => {
        try {
          const plan = planProjectMutation(get.result, mutation);
          if (!plan) return;
          if (plan.record) records.put(plan.record);
          else records.delete(['project', mutation.id]);

          const cursorRequest = outbox.openCursor();
          cursorRequest.onsuccess = () => {
            try {
              const cursor = cursorRequest.result;
              if (cursor) {
                const pending = cursor.value as StoredChange;
                if (pending.entity === 'project' && pending.id === mutation.id) cursor.delete();
                cursor.continue();
              } else if (plan.change) {
                outbox.add({ ...plan.change });
              }
            } catch (err) { abort(err); }
          };
        } catch (err) { abort(err); }
      };
    });
  }

  async getRecord(entity: EntityType, id: string): Promise<LocalRecord | undefined> {
    const tx = await this.tx(['records'], 'readonly');
    return this.wrap(tx.objectStore('records').get([entity, id]) as IDBRequest<LocalRecord | undefined>);
  }

  async listRecords(entity: EntityType): Promise<LocalRecord[]> {
    const tx = await this.tx(['records'], 'readonly');
    const range = IDBKeyRange.bound([entity, ''], [entity, '￿']);
    return this.wrap(tx.objectStore('records').getAll(range) as IDBRequest<LocalRecord[]>);
  }

  async deleteRecord(entity: EntityType, id: string): Promise<void> {
    const tx = await this.tx(['records'], 'readwrite');
    tx.objectStore('records').delete([entity, id]);
    await this.done(tx);
  }

  async enqueue(change: OutboxChange): Promise<void> {
    const tx = await this.tx(['outbox'], 'readwrite');
    tx.objectStore('outbox').add({ ...change });
    await this.done(tx);
  }

  async outbox(limit: number): Promise<OutboxChange[]> {
    const tx = await this.tx(['outbox'], 'readonly');
    const rows = await this.wrap(
      tx.objectStore('outbox').getAll(undefined, limit >= 0xffffffff ? undefined : limit) as IDBRequest<StoredChange[]>,
    );
    return rows.map(({ seq: _seq, ...change }) => change);
  }

  async removeFromOutbox(changeIds: string[]): Promise<void> {
    if (!changeIds.length) return;
    const tx = await this.tx(['outbox'], 'readwrite');
    const store = tx.objectStore('outbox');
    const index = store.index('changeId');
    const keys = await Promise.all(changeIds.map((id) => this.wrap(index.getKey(id))));
    for (const key of keys) if (key !== undefined) store.delete(key);
    await this.done(tx);
  }

  async outboxSize(): Promise<number> {
    const tx = await this.tx(['outbox'], 'readonly');
    return this.wrap(tx.objectStore('outbox').count());
  }

  private async updateConflictNotices(update: (existing: ConflictNotice[] | undefined) => ConflictNotice[]): Promise<void> {
    const tx = await this.tx(['meta'], 'readwrite');
    const meta = tx.objectStore('meta');
    return new Promise<void>((resolve, reject) => {
      let failure: unknown;
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(failure ?? tx.error ?? new Error('Conflict notice update aborted'));
      const request = meta.get(CONFLICT_NOTICES_KEY) as IDBRequest<{ key: string; value: ConflictNotice[] } | undefined>;
      request.onsuccess = () => {
        try {
          meta.put({ key: CONFLICT_NOTICES_KEY, value: update(request.result?.value) });
        } catch (err) {
          failure = err;
          tx.abort();
        }
      };
    });
  }

  async addConflictNotice(notice: ConflictNotice): Promise<void> {
    await this.updateConflictNotices((existing) => addNotice(existing, notice));
  }

  async dismissConflictNotices(changeIds: string[]): Promise<void> {
    await this.updateConflictNotices((existing) => dismissNotices(existing, changeIds));
  }

  async getMeta<T>(key: string): Promise<T | undefined> {
    const tx = await this.tx(['meta'], 'readonly');
    const row = await this.wrap(tx.objectStore('meta').get(key) as IDBRequest<{ key: string; value: T } | undefined>);
    return row?.value;
  }

  async setMeta(key: string, value: unknown): Promise<void> {
    const tx = await this.tx(['meta'], 'readwrite');
    tx.objectStore('meta').put({ key, value });
    await this.done(tx);
  }
}
