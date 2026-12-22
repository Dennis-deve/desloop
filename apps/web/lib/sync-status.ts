import type { ConflictNotice, TrySyncResult } from '@desloop/sync-client';

export function describeConflict(notice: ConflictNotice): string {
  if (notice.conflictId) return 'A project edit was saved as a conflict copy. After syncing, open your projects and compare the copies.';
  if (notice.reason === 'edited_since') return 'A project changed on another device and was not deleted. Review it before trying again.';
  return 'A project conflict needs review. Check your projects before making further changes.';
}

/** Describe all outcomes, not just connectivity. The server can reject or conflict individual changes. */
export function describeSync(result: TrySyncResult, pending: number): { status: string; notices: string[] } {
  if (!result.ok) return { status: 'Could not reach the server. Try syncing again when online.', notices: [] };

  const { report } = result;
  const notices: string[] = [];
  if (report.pushed.rejected) {
    notices.push('The server rejected one or more changes. Review the sync history below and check your work.');
  }
  if (report.conflicts.some((c) => c.conflictId)) {
    notices.push('A project edit was saved as a conflict copy. After syncing, open your projects and compare the copies.');
  }
  if (report.conflicts.some((c) => c.reason === 'edited_since' && !c.conflictId)) {
    notices.push('A project changed on another device and was not deleted. Review it before trying again.');
  }
  if (report.conflicts.some((c) => !c.conflictId && c.reason !== 'edited_since') ||
      (report.pushed.conflict > 0 && report.conflicts.length === 0)) {
    notices.push('A project conflict needs review. Check your projects before making further changes.');
  }
  if (report.retryable > 0) return { status: 'The server could not save some changes. They remain queued; try syncing again later.', notices };
  if (report.deferred) return { status: 'A project is still waiting to sync. Try syncing again.', notices };
  if (pending > 0) return { status: 'Some changes are still waiting to sync. Try syncing again.', notices };
  if (notices.length) return { status: 'Sync finished with issues to review.', notices };
  return { status: 'Sync complete.', notices };
}
