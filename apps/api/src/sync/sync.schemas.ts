import { z } from 'zod';

const uuid = z.string().uuid();
const timestamp = z.string().datetime({ offset: true });

const base = {
  changeId: uuid,
  id: uuid,
  clientUpdatedAt: timestamp,
};

const progressChange = z.object({
  ...base,
  entity: z.literal('lesson_progress'),
  op: z.literal('upsert'),
  data: z.object({
    lessonId: z.string().min(1).max(100),
    furthestStep: z.number().int().min(0).max(100_000),
    completed: z.boolean(),
  }),
});

const quizAttemptChange = z.object({
  ...base,
  entity: z.literal('quiz_attempt'),
  op: z.literal('upsert'),
  data: z.object({
    quizId: z.string().min(1).max(100),
    score: z.number().min(0).max(100_000),
    answers: z.array(z.unknown()).max(500),
    attemptedAt: timestamp,
  }),
});

export const MAX_PROJECT_BYTES = 512 * 1024;

const projectData = z
  .object({
    name: z.string().trim().min(1).max(120),
    files: z.record(z.string().min(1).max(200), z.string()),
  })
  .refine((d) => JSON.stringify(d.files).length <= MAX_PROJECT_BYTES, {
    message: `Project files are limited to ${MAX_PROJECT_BYTES} bytes`,
  });

const projectChange = z.discriminatedUnion('op', [
  z.object({
    ...base,
    entity: z.literal('project'),
    op: z.literal('upsert'),
    baseVersion: z.number().int().min(0),
    data: projectData,
  }),
  z.object({
    ...base,
    entity: z.literal('project'),
    op: z.literal('delete'),
    baseVersion: z.number().int().min(0),
  }),
]);

export const changeSchema = z.union([progressChange, quizAttemptChange, projectChange]);
export type Change = z.infer<typeof changeSchema>;
export type ProgressChange = z.infer<typeof progressChange>;
export type QuizAttemptChange = z.infer<typeof quizAttemptChange>;
export type ProjectChange = z.infer<typeof projectChange>;

export const MAX_CHANGES_PER_PUSH = 200;

// Each change is validated on its own, so one bad change cannot sink the batch.
export const pushSchema = z.object({
  deviceId: z.string().min(1).max(64),
  changes: z.array(z.unknown()).max(MAX_CHANGES_PER_PUSH),
});
export type PushDto = z.infer<typeof pushSchema>;

export const pullQuerySchema = z.object({
  since: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(500).default(200),
});
export type PullQuery = z.infer<typeof pullQuerySchema>;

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
