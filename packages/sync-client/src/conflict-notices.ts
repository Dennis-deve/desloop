import { ConflictNotice } from './types';

export const CONFLICT_NOTICES_KEY = 'conflict-notices';

/** Keep unresolved notices until the learner marks them reviewed; retries must not duplicate them. */
export function addNotice(existing: ConflictNotice[] | undefined, notice: ConflictNotice): ConflictNotice[] {
  const notices = existing ?? [];
  return notices.some((item) => item.changeId === notice.changeId) ? notices : [...notices, notice];
}

export function dismissNotices(existing: ConflictNotice[] | undefined, changeIds: string[]): ConflictNotice[] {
  const ids = new Set(changeIds);
  return (existing ?? []).filter((item) => !ids.has(item.changeId));
}
