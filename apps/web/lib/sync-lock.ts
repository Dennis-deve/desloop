const LOCK_NAME = 'desloop-sync-database-v1';

/** Use the browser's origin-wide lock for tabs sharing the desloop IndexedDB database. */
export function createSyncLock(manager?: Pick<LockManager, 'request'>): <T>(work: () => Promise<T>) => Promise<T> {
  return async <T>(work: () => Promise<T>): Promise<T> => manager
    ? await manager.request(LOCK_NAME, { mode: 'exclusive' }, () => work())
    : await work(); // Web Locks are unavailable in some browsers; cross-tab exclusion is not guaranteed there.
}
