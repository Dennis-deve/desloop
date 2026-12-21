import { EntityType, LocalRecord, OutboxChange, SyncStore } from './types';

/** In-memory store for tests and server-side use. Nothing survives a restart. */
export class MemoryStore implements SyncStore {
  private records = new Map<string, LocalRecord>();
  private queue: OutboxChange[] = [];
  private meta = new Map<string, unknown>();

  private key = (entity: EntityType, id: string) => `${entity}:${id}`;

  async putRecord(record: LocalRecord) {
    this.records.set(this.key(record.entity, record.id), structuredClone(record));
  }

  async putRecordAndEnqueue(record: LocalRecord, change: OutboxChange) {
    // Clone and validate before mutating either collection, matching IndexedDB's atomic behavior.
    const savedRecord = structuredClone(record);
    const savedChange = structuredClone(change);
    if (this.queue.some((c) => c.changeId === savedChange.changeId)) throw new Error('Duplicate changeId');
    this.records.set(this.key(record.entity, record.id), savedRecord);
    this.queue.push(savedChange);
  }

  async getRecord(entity: EntityType, id: string) {
    const r = this.records.get(this.key(entity, id));
    return r ? structuredClone(r) : undefined;
  }

  async listRecords(entity: EntityType) {
    return [...this.records.values()].filter((r) => r.entity === entity).map((r) => structuredClone(r));
  }

  async deleteRecord(entity: EntityType, id: string) {
    this.records.delete(this.key(entity, id));
  }

  async enqueue(change: OutboxChange) {
    this.queue.push(structuredClone(change));
  }

  async outbox(limit: number) {
    return this.queue.slice(0, limit).map((c) => structuredClone(c));
  }

  async removeFromOutbox(changeIds: string[]) {
    const drop = new Set(changeIds);
    this.queue = this.queue.filter((c) => !drop.has(c.changeId));
  }

  async outboxSize() {
    return this.queue.length;
  }

  async getMeta<T>(key: string) {
    return this.meta.has(key) ? (structuredClone(this.meta.get(key)) as T) : undefined;
  }

  async setMeta(key: string, value: unknown) {
    this.meta.set(key, structuredClone(value));
  }
}
