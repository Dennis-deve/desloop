import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import type { SyncReport } from '@desloop/sync-client';
import { describeConflict, describeSync } from '../lib/sync-status.ts';

function report(over: Partial<SyncReport> = {}): SyncReport {
  return { pushed: { applied: 0, merged: 0, duplicate: 0, conflict: 0, rejected: 0 }, pulled: 0, retryable: 0, deferred: false, conflicts: [], ...over };
}

test('reports success only when nothing is waiting and no issues are reported', () => {
  assert.deepEqual(describeSync({ ok: true, report: report() }, 0), { status: 'Sync complete.', notices: [] });
  assert.match(describeSync({ ok: true, report: report() }, 2).status, /still waiting/);
  assert.match(describeSync({ ok: true, report: report({ deferred: true }) }, 0).status, /waiting/);
  assert.match(describeSync({ ok: false, offline: true }, 2).status, /Could not reach/);
});

test('shows a retryable server error without calling it a permanent rejection', () => {
  const result = describeSync({ ok: true, report: report({ retryable: 1, deferred: true }) }, 1);
  assert.match(result.status, /remain queued/);
  assert.deepEqual(result.notices, []);
});

test('describes conflict copies and delete conflicts without conflating them', () => {
  const r = report({ pushed: { applied: 0, merged: 0, duplicate: 0, conflict: 2, rejected: 0 }, conflicts: [
    { entity: 'project', id: 'one', conflictId: 'copy' },
    { entity: 'project', id: 'two', reason: 'edited_since' },
  ] });
  const result = describeSync({ ok: true, report: r }, 0);
  assert.match(result.status, /issues/);
  assert.equal(result.notices.length, 2);
  assert.match(result.notices[0], /conflict copy/);
  assert.match(result.notices[1], /not deleted/);
});

test('retains rejection and conflict warnings even when a pull was deferred or work remains', () => {
  const r = report({ deferred: true, pushed: { applied: 0, merged: 0, duplicate: 0, conflict: 1, rejected: 1 }, conflicts: [
    { entity: 'project', id: 'one', conflictId: 'copy' },
  ] });
  const result = describeSync({ ok: true, report: r }, 2);
  assert.match(result.status, /waiting/);
  assert.equal(result.notices.length, 2);
  assert.match(result.notices[0], /rejected/);
  assert.match(result.notices[1], /conflict copy/);
});

test('durable notices describe copies, refused deletes, and unknown conflicts accurately', () => {
  const base = { changeId: 'c1', entity: 'project' as const, id: 'p1', at: '2026-12-10T08:00:00.000Z' };
  assert.match(describeConflict({ ...base, conflictId: 'copy' }), /conflict copy/);
  assert.match(describeConflict({ ...base, reason: 'edited_since' }), /not deleted/);
  assert.match(describeConflict(base), /needs review/);
});

test('an unknown conflict does not claim a copy was created or a deletion was prevented', () => {
  const r = report({ pushed: { applied: 0, merged: 0, duplicate: 0, conflict: 1, rejected: 0 }, conflicts: [
    { entity: 'project', id: 'one' },
  ] });
  const result = describeSync({ ok: true, report: r }, 0);
  assert.match(result.notices[0], /needs review/);
  assert.doesNotMatch(result.notices[0], /copy|deleted/);
});
