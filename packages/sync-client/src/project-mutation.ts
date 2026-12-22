import { LocalRecord, OutboxChange, ProjectMutation } from './types';

/** Build the record/outbox changes from the latest record inside the store's transaction. */
export function planProjectMutation(existing: LocalRecord | undefined, mutation: ProjectMutation):
  { record: LocalRecord | null; change: OutboxChange | null } | null {
  const { id, changeId, clientUpdatedAt } = mutation;
  if (mutation.op === 'delete') {
    if (!existing) return null;
    if (existing.serverVersion === null) return { record: null, change: null };
    return {
      record: { ...existing, deleted: true },
      change: { entity: 'project', op: 'delete', id, changeId, clientUpdatedAt, baseVersion: existing.version },
    };
  }

  const baseVersion = existing?.version ?? 0;
  return {
    record: {
      entity: 'project', id,
      data: { name: mutation.name, files: mutation.files, conflictOf: existing?.data.conflictOf ?? null },
      deleted: false, serverVersion: existing?.serverVersion ?? null, version: baseVersion,
    },
    change: {
      entity: 'project', op: 'upsert', id, changeId, clientUpdatedAt, baseVersion,
      data: { name: mutation.name, files: mutation.files },
    },
  };
}
