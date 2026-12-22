import { LocalRecord, OutboxChange, ProgressMutation } from './types';

/** Plan a monotonic progress update against the record read inside the store transaction. */
export function planProgressMutation(existing: LocalRecord | undefined, input: ProgressMutation):
  { record: LocalRecord; change: OutboxChange } | null {
  const furthestStep = Math.max(existing?.data.furthestStep ?? 0, input.furthestStep);
  const completed = Boolean(existing?.data.completed) || input.completed;
  if (existing && furthestStep === existing.data.furthestStep && completed === Boolean(existing.data.completed)) return null;
  const id = existing?.id ?? input.recordId;
  const data = { lessonId: input.lessonId, furthestStep, completed };
  return {
    record: { entity: 'lesson_progress', id, data, deleted: false, serverVersion: existing?.serverVersion ?? null, version: existing?.version ?? 0 },
    change: { entity: 'lesson_progress', op: 'upsert', id, data, changeId: input.changeId, clientUpdatedAt: input.clientUpdatedAt },
  };
}
