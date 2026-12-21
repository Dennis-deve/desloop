export type EntityType = 'lesson_progress' | 'quiz_attempt' | 'project';

/** A change waiting to be sent to the server. */
export interface OutboxChange {
  /** Stays the same across retries, so the server can recognise a change it already applied. */
  changeId: string;
  entity: EntityType;
  op: 'upsert' | 'delete';
  id: string;
  /** Projects only: the server version this edit was made against. */
  baseVersion?: number;
  data?: Record<string, any>;
  clientUpdatedAt: string;
}

export type ChangeStatus = 'applied' | 'merged' | 'duplicate' | 'conflict' | 'rejected';

export interface ChangeResult {
  changeId: string | null;
  status: ChangeStatus;
  id?: string;
  version?: number;
  serverVersion?: number;
  conflictId?: string;
  reason?: string;
}

export interface ServerChange {
  entity: EntityType;
  id: string;
  deleted: boolean;
  serverVersion: number;
  data: Record<string, any>;
}

export interface PullResponse {
  changes: ServerChange[];
  nextSince: number;
  hasMore: boolean;
}

export interface Transport {
  push(deviceId: string, changes: OutboxChange[]): Promise<ChangeResult[]>;
  pull(since: number, limit: number): Promise<PullResponse>;
}

/** The device cannot reach the server (offline, timeout, server error). The outbox is kept. */
export class NetworkError extends Error {
  constructor(message = 'Network unavailable') {
    super(message);
    this.name = 'NetworkError';
  }
}

/** The access token is missing or expired. Refresh it and call sync again. */
export class AuthExpiredError extends Error {
  constructor() {
    super('Access token expired');
    this.name = 'AuthExpiredError';
  }
}

export interface LocalRecord {
  entity: EntityType;
  id: string;
  data: Record<string, any>;
  deleted: boolean;
  /** null until the server has seen this record. */
  serverVersion: number | null;
  /** Last row version known from the server, used as baseVersion for the next project edit. */
  version: number;
}

export interface RejectedChange {
  changeId: string | null;
  entity: EntityType;
  id: string;
  reason: string;
  at: string;
}

export interface ConflictNotice {
  changeId: string;
  entity: EntityType;
  id: string;
  conflictId?: string;
  reason?: string;
  at: string;
}

export type ProgressMutation = {
  lessonId: string;
  furthestStep: number;
  completed: boolean;
  recordId: string;
  changeId: string;
  clientUpdatedAt: string;
};

export type ProjectMutation =
  | { op: 'upsert'; id: string; name: string; files: Record<string, string>; changeId: string; clientUpdatedAt: string }
  | { op: 'delete'; id: string; changeId: string; clientUpdatedAt: string };

/** Local storage the sync client needs. Implemented by IndexedDbStore (browser) and MemoryStore (tests). */
export interface SyncStore {
  putRecord(record: LocalRecord): Promise<void>;
  /** Save a local record and its outbox entry together, or save neither. */
  putRecordAndEnqueue(record: LocalRecord, change: OutboxChange): Promise<void>;
  /** Merge progress against the latest record and enqueue it in one transaction. */
  mutateProgress(mutation: ProgressMutation): Promise<boolean>;
  /** Merge a pulled progress record with the latest local copy atomically. */
  applyPulledProgress(record: LocalRecord): Promise<void>;
  /** Apply a pulled project only if no local project mutation is queued; return whether applied. */
  applyPulledProject(record: LocalRecord): Promise<boolean>;
  /** Update server metadata without overwriting a concurrently edited record. */
  updateRecordVersion(entity: EntityType, id: string, serverVersion: number, version?: number): Promise<void>;
  /** Apply a project edit or deletion and replace its queued changes in one transaction. */
  mutateProject(mutation: ProjectMutation): Promise<void>;
  getRecord(entity: EntityType, id: string): Promise<LocalRecord | undefined>;
  listRecords(entity: EntityType): Promise<LocalRecord[]>;
  deleteRecord(entity: EntityType, id: string): Promise<void>;

  enqueue(change: OutboxChange): Promise<void>;
  /** Oldest first. */
  outbox(limit: number): Promise<OutboxChange[]>;
  removeFromOutbox(changeIds: string[]): Promise<void>;
  outboxSize(): Promise<number>;

  /** Record and acknowledge conflict notices atomically across clients sharing the store. */
  addConflictNotice(notice: ConflictNotice): Promise<void>;
  dismissConflictNotices(changeIds: string[]): Promise<void>;

  getMeta<T = unknown>(key: string): Promise<T | undefined>;
  setMeta(key: string, value: unknown): Promise<void>;
}
