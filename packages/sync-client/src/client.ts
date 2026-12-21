import { SyncReport, Syncer } from './syncer';
import { LocalRecord, NetworkError, OutboxChange, SyncStore, Transport } from './types';

export interface SyncClientOptions {
  store: SyncStore;
  transport: Transport;
  now?: () => string;
  uuid?: () => string;
  /** Optional cross-client lock shared by clients using the same local database. */
  withSyncLock?: <T>(work: () => Promise<T>) => Promise<T>;
}

export type TrySyncResult = { ok: true; report: SyncReport } | { ok: false; offline: true };

/**
 * What the app talks to. Every write lands in local storage first and joins the outbox, so
 * the app works with no connection; sync() sends the outbox and fetches what is new.
 */
export class SyncClient {
  private constructor(
    private readonly store: SyncStore,
    private readonly syncer: Syncer,
    private readonly now: () => string,
    private readonly uuid: () => string,
  ) {}

  static async create(opts: SyncClientOptions): Promise<SyncClient> {
    const uuid = opts.uuid ?? (() => globalThis.crypto.randomUUID());
    const now = opts.now ?? (() => new Date().toISOString());

    let deviceId = await opts.store.getMeta<string>('deviceId');
    if (!deviceId) {
      deviceId = `device-${uuid().slice(0, 8)}`;
      await opts.store.setMeta('deviceId', deviceId);
    }
    const syncer = new Syncer(opts.store, opts.transport, { deviceId, now, withSyncLock: opts.withSyncLock });
    return new SyncClient(opts.store, syncer, now, uuid);
  }

  // ------------------------------------------------------------ lesson progress

  /** Returns false when the learner is not further along than before, so nothing is queued. */
  async recordProgress(lessonId: string, furthestStep: number, completed = false): Promise<boolean> {
    const existing = await this.findProgress(lessonId);
    const step = Math.max(existing?.data.furthestStep ?? 0, furthestStep);
    const done = Boolean(existing?.data.completed) || completed;
    if (existing && step === existing.data.furthestStep && done === Boolean(existing.data.completed)) return false;

    const id = existing?.id ?? this.uuid();
    const data = { lessonId, furthestStep: step, completed: done };
    await this.store.putRecordAndEnqueue({
      entity: 'lesson_progress',
      id,
      data,
      deleted: false,
      serverVersion: existing?.serverVersion ?? null,
      version: existing?.version ?? 0,
    }, this.makeChange({ entity: 'lesson_progress', op: 'upsert', id, data }));
    return true;
  }

  async getProgress(lessonId: string) {
    const r = await this.findProgress(lessonId);
    return r ? { lessonId, furthestStep: r.data.furthestStep as number, completed: Boolean(r.data.completed) } : undefined;
  }

  private async findProgress(lessonId: string) {
    return (await this.store.listRecords('lesson_progress')).find((r) => r.data.lessonId === lessonId && !r.deleted);
  }

  // ------------------------------------------------------------ quiz attempts

  async recordQuizAttempt(input: { quizId: string; score: number; answers: unknown[]; attemptedAt?: string }): Promise<string> {
    const id = this.uuid();
    const data = {
      quizId: input.quizId,
      score: input.score,
      answers: input.answers,
      attemptedAt: input.attemptedAt ?? this.now(),
    };
    await this.store.putRecordAndEnqueue(
      { entity: 'quiz_attempt', id, data, deleted: false, serverVersion: null, version: 0 },
      this.makeChange({ entity: 'quiz_attempt', op: 'upsert', id, data }),
    );
    return id;
  }

  async listQuizAttempts(quizId?: string): Promise<LocalRecord[]> {
    const all = await this.store.listRecords('quiz_attempt');
    return quizId ? all.filter((r) => r.data.quizId === quizId) : all;
  }

  // ------------------------------------------------------------ projects

  /** Create or edit a project. Several offline edits collapse into one queued change. */
  async saveProject(input: { id?: string; name: string; files: Record<string, string> }): Promise<string> {
    const id = input.id ?? this.uuid();
    // Replace the local record and pending edits in one store transaction. The new change id
    // lets the server distinguish this edit from an older request whose reply was lost.
    await this.store.mutateProject({
      op: 'upsert', id, name: input.name, files: input.files,
      changeId: this.uuid(), clientUpdatedAt: this.now(),
    });
    return id;
  }

  async deleteProject(id: string): Promise<void> {
    await this.store.mutateProject({ op: 'delete', id, changeId: this.uuid(), clientUpdatedAt: this.now() });
  }

  async listProjects(): Promise<LocalRecord[]> {
    return (await this.store.listRecords('project')).filter((r) => !r.deleted);
  }

  // ------------------------------------------------------------ syncing

  pendingCount(): Promise<number> {
    return this.store.outboxSize();
  }

  /** Throws NetworkError or AuthExpiredError. */
  sync(): Promise<SyncReport> {
    return this.syncer.syncOnce();
  }

  /** Like sync(), but being offline is an ordinary result instead of an error. Auth errors still throw. */
  async trySync(): Promise<TrySyncResult> {
    try {
      return { ok: true, report: await this.syncer.syncOnce() };
    } catch (err) {
      if (err instanceof NetworkError) return { ok: false, offline: true };
      throw err;
    }
  }

  rejectedChanges() {
    return this.syncer.rejected();
  }

  // ------------------------------------------------------------ internals

  private makeChange(change: Omit<OutboxChange, 'changeId' | 'clientUpdatedAt'>): OutboxChange {
    return { ...change, changeId: this.uuid(), clientUpdatedAt: this.now() };
  }

}
