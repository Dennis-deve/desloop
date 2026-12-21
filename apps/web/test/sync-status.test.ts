import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import type { SyncReport } from '@desloop/sync-client';
import { describeSync } from '../lib/sync-status.ts';

function report(over: Partial<SyncReport> = {}): SyncReport {
  return { pushed: { applied: 0, merged: 0, duplicate: 0, conflict: 0, rejected: 0 }, pulled: 0, deferred: false, conflicts: [], ...over };
}

test('reports success only when nothing is waiting and no issues are reported', () => {
  assert.deepEqual(describeSync({ ok: true, report: report() }, 0), { status: 'Sync complete.', notices: [] });
  assert.match(describeSync({ ok: true, report: report() }, 2).status, /still waiting/);
  assert.match(describeSync({ ok: true, report: report({ deferred: true }) }, 0).status, /waiting/);
  assert.match(describeSync({ ok: false, offline: true }, 2).status, /Could not reach/);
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

test('an unknown conflict does not claim a copy was created or a deletion was prevented', () => {
  const r = report({ pushed: { applied: 0, merged: 0, duplicate: 0, conflict: 1, rejected: 0 }, conflicts: [
    { entity: 'project', id: 'one' },
  ] });
  const result = describeSync({ ok: true, report: r }, 0);
  assert.match(result.notices[0], /needs review/);
  assert.doesNotMatch(result.notices[0], /copy|deleted/);
});
