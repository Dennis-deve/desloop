import {
  ChangeResult,
  ConflictNotice,
  LocalRecord,
  OutboxChange,
  RejectedChange,
  ServerChange,
  SyncStore,
  Transport,
} from './types';
import { CONFLICT_NOTICES_KEY } from './conflict-notices';

export interface SyncReport {
  pushed: { applied: number; merged: number; duplicate: number; conflict: number; rejected: number };
  pulled: number;
  /** Changes the server could not process due to an internal error; these remain queued. */
  retryable: number;
  /** A server page was left for retry because a local project edit still needs to sync. */
  deferred: boolean;
  /** Projects whose offline edit was saved as a separate copy because another device edited first. */
  conflicts: Array<{ entity: string; id: string; conflictId?: string; reason?: string }>;
}

export interface SyncerOptions {
  deviceId: string;
  /** Most changes per push. */
  batchSize?: number;
  /** Rough cap on the JSON size of one push; the server rejects bodies over 2 MB. */
  maxBatchBytes?: number;
  pullLimit?: number;
  now?: () => string;
  /** Optional cross-client lock for the entire push/pull cycle. */
  withSyncLock?: <T>(work: () => Promise<T>) => Promise<T>;
}

const CURSOR_KEY = 'cursor';
const REJECTED_KEY = 'rejected';
const MAX_REJECTED_KEPT = 100;

export class Syncer {
  private readonly batchSize: number;
  private readonly maxBatchBytes: number;
  private readonly pullLimit: number;
  private readonly now: () => string;
  private running: Promise<SyncReport> | null = null;

  constructor(
    private readonly store: SyncStore,
    private readonly transport: Transport,
    private readonly opts: SyncerOptions,
  ) {
    this.batchSize = opts.batchSize ?? 100;
    this.maxBatchBytes = opts.maxBatchBytes ?? 700_000;
    this.pullLimit = opts.pullLimit ?? 200;
    this.now = opts.now ?? (() => new Date().toISOString());
  }

  /**
   * Send everything in the outbox, then fetch everything new. Throws NetworkError or
   * AuthExpiredError and leaves the outbox untouched when the server cannot be reached,
   * so the caller can simply try again later.
   */
  async syncOnce(): Promise<SyncReport> {
    // The same tab may request sync from multiple events at once. Share the in-flight
    // operation so two pushes/pulls cannot race each other within this client.
    if (this.running) return this.running;
    const operation = this.opts.withSyncLock
      ? this.opts.withSyncLock(() => this.performSync())
      : this.performSync();
    this.running = operation;
    try {
      return await operation;
    } finally {
      if (this.running === operation) this.running = null;
    }
  }

  private async performSync(): Promise<SyncReport> {
    const report: SyncReport = {
      pushed: { applied: 0, merged: 0, duplicate: 0, conflict: 0, rejected: 0 },
      pulled: 0,
      retryable: 0,
      deferred: false,
      conflicts: [],
    };

    for (;;) {
      const batch = this.fitToBytes(await this.store.outbox(this.batchSize));
      if (!batch.length) break;

      const results = await this.transport.push(this.opts.deviceId, batch);
      const handled = await this.applyResults(batch, results, report);
      // Do not hammer the server or spin on an error that cannot succeed immediately.
      if (handled === 0 || report.retryable > 0) break;
    }

    let since = (await this.store.getMeta<number>(CURSOR_KEY)) ?? 0;
    for (;;) {
      const page = await this.transport.pull(since, this.pullLimit);
      for (const change of page.changes) {
        if (!await this.applyServerChange(change)) {
          // Do not advance past a project whose newer local edit is still queued.
          // The page can be safely revisited after the outbox is pushed.
          report.deferred = true;
          return report;
        }
        report.pulled++;
      }
      since = page.nextSince;
      await this.store.setMeta(CURSOR_KEY, since);
      if (!page.hasMore) break;
    }

    return report;
  }

  async rejected(): Promise<RejectedChange[]> {
    return (await this.store.getMeta<RejectedChange[]>(REJECTED_KEY)) ?? [];
  }

  async conflictNotices(): Promise<ConflictNotice[]> {
    return (await this.store.getMeta<ConflictNotice[]>(CONFLICT_NOTICES_KEY)) ?? [];
  }

  async dismissConflictNotices(changeIds: string[]): Promise<void> {
    await this.store.dismissConflictNotices(changeIds);
  }

  private fitToBytes(batch: OutboxChange[]): OutboxChange[] {
    const out: OutboxChange[] = [];
    let bytes = 0;
    for (const change of batch) {
      const size = JSON.stringify(change).length;
      if (out.length > 0 && bytes + size > this.maxBatchBytes) break;
      out.push(change);
      bytes += size;
    }
    return out;
  }

  private async applyResults(batch: OutboxChange[], results: ChangeResult[], report: SyncReport): Promise<number> {
    const byChangeId = new Map(results.map((r) => [r.changeId, r]));
    const done: string[] = [];

    for (const change of batch) {
      const result = byChangeId.get(change.changeId);
      if (!result) continue; // stays in the outbox for the next attempt
      // The API uses reason 'error' for an internal failure rolled back to a savepoint.
      // It did not commit the change: keep the same ID and payload for a later retry.
      if (result.status === 'rejected' && result.reason === 'error') {
        report.retryable++;
        continue;
      }
      done.push(change.changeId);
      report.pushed[result.status]++;

      if (result.status === 'rejected') {
        await this.rememberRejected(change, result);
        continue;
      }
      // A retry is labelled duplicate by the API but retains the original conflict details.
      const conflicted = result.status === 'conflict' || (result.status === 'duplicate' &&
        (Boolean(result.conflictId) || result.reason === 'edited_since'));
      if (conflicted) {
        await this.store.addConflictNotice({
          changeId: change.changeId, entity: change.entity, id: change.id,
          conflictId: result.conflictId, reason: result.reason, at: this.now(),
        });
        report.conflicts.push({ entity: change.entity, id: change.id, conflictId: result.conflictId, reason: result.reason });
      }
      await this.reconcileLocal(change, result, conflicted);
    }

    await this.store.removeFromOutbox(done);
    return done.length;
  }

  private async reconcileLocal(change: OutboxChange, result: ChangeResult, conflicted: boolean): Promise<void> {
    // The server already had a row for this lesson under another id (another device made it first).
    // Drop our copy; the pull below brings the canonical one.
    if (result.id && result.id !== change.id) {
      await this.store.deleteRecord(change.entity, change.id);
      return;
    }

    if (!conflicted && result.serverVersion !== undefined) {
      await this.store.updateRecordVersion(change.entity, change.id, result.serverVersion, result.version);
    }
  }

  private async rememberRejected(change: OutboxChange, result: ChangeResult): Promise<void> {
    const kept = (await this.store.getMeta<RejectedChange[]>(REJECTED_KEY)) ?? [];
    kept.push({
      changeId: change.changeId,
      entity: change.entity,
      id: change.id,
      reason: result.reason ?? 'unknown',
      at: this.now(),
    });
    await this.store.setMeta(REJECTED_KEY, kept.slice(-MAX_REJECTED_KEPT));
  }

  private async applyServerChange(change: ServerChange): Promise<boolean> {
    const record: LocalRecord = {
      entity: change.entity,
      id: change.id,
      data: { ...change.data },
      deleted: change.deleted,
      serverVersion: change.serverVersion,
      version: typeof change.data.version === 'number' ? change.data.version : 0,
    };

    if (change.entity === 'lesson_progress') {
      // Read and merge in the same transaction as the write, so a newer local save cannot be overwritten.
      await this.store.applyPulledProgress(record);
    } else if (change.entity === 'project') {
      return this.store.applyPulledProject(record);
    } else {
      await this.store.putRecord(record);
    }
    return true;
  }
}
