import { ConflictNotice, EntityType, LocalRecord, OutboxChange, ProgressMutation, ProjectMutation, SyncStore } from './types';
import { addNotice, CONFLICT_NOTICES_KEY, dismissNotices } from './conflict-notices';
import { planProjectMutation } from './project-mutation';
import { planProgressMutation } from './progress-mutation';
import { mergePulledProgress, mergeRecordVersion } from './record-reconcile';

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

  async mutateProgress(mutation: ProgressMutation): Promise<boolean> {
    const input = structuredClone(mutation);
    const existing = [...this.records.values()].find((r) => r.entity === 'lesson_progress' && !r.deleted && r.data.lessonId === input.lessonId);
    const plan = planProgressMutation(existing, input);
    if (!plan) return false;
    const record = structuredClone(plan.record);
    const change = structuredClone(plan.change);
    if (this.queue.some((c) => c.changeId === change.changeId)) throw new Error('Duplicate changeId');
    this.records.set(this.key(record.entity, record.id), record);
    this.queue.push(change);
    return true;
  }

  async applyPulledProgress(record: LocalRecord): Promise<void> {
    const remote = structuredClone(record);
    const key = this.key(remote.entity, remote.id);
    this.records.set(key, structuredClone(mergePulledProgress(this.records.get(key), remote)));
  }

  async applyPulledProject(record: LocalRecord): Promise<boolean> {
    const remote = structuredClone(record);
    if (this.queue.some((change) => change.entity === 'project' && change.id === remote.id)) return false;
    this.records.set(this.key(remote.entity, remote.id), remote);
    return true;
  }

  async updateRecordVersion(entity: EntityType, id: string, serverVersion: number, version?: number): Promise<void> {
    const key = this.key(entity, id);
    const local = this.records.get(key);
    if (local) this.records.set(key, structuredClone(mergeRecordVersion(local, serverVersion, version)));
  }

  async mutateProject(mutation: ProjectMutation) {
    const input = structuredClone(mutation);
    const key = this.key('project', input.id);
    const plan = planProjectMutation(this.records.get(key), input);
    if (!plan) return;
    const record = plan.record ? structuredClone(plan.record) : null;
    const change = plan.change ? structuredClone(plan.change) : null;
    const nextQueue = this.queue.filter((c) => c.entity !== 'project' || c.id !== input.id);
    if (change && nextQueue.some((c) => c.changeId === change.changeId)) throw new Error('Duplicate changeId');
    if (record) this.records.set(key, record);
    else this.records.delete(key);
    this.queue = change ? [...nextQueue, change] : nextQueue;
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

  async addConflictNotice(notice: ConflictNotice): Promise<void> {
    const saved = structuredClone(notice);
    const existing = this.meta.get(CONFLICT_NOTICES_KEY) as ConflictNotice[] | undefined;
    this.meta.set(CONFLICT_NOTICES_KEY, structuredClone(addNotice(existing, saved)));
  }

  async dismissConflictNotices(changeIds: string[]): Promise<void> {
    const existing = this.meta.get(CONFLICT_NOTICES_KEY) as ConflictNotice[] | undefined;
    this.meta.set(CONFLICT_NOTICES_KEY, dismissNotices(existing, changeIds));
  }

  async getMeta<T>(key: string) {
    return this.meta.has(key) ? (structuredClone(this.meta.get(key)) as T) : undefined;
  }

  async setMeta(key: string, value: unknown) {
    this.meta.set(key, structuredClone(value));
  }
}
