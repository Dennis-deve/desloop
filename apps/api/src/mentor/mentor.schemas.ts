import { z } from 'zod';

export const askSchema = z
  .object({
  /** Optional only for the explainer, which has a default question. */
  question: z.string().trim().max(600).default(''),
  agent: z.enum(['mentor', 'coach', 'explain']).default('mentor'),
  stepIndex: z.number().int().min(0).max(100).optional(),
  topic: z.enum(['html', 'css', 'javascript', 'python']).optional(),
  lessonId: z.string().regex(/^[a-z0-9-]+$/).max(64).optional(),
  code: z.string().max(6000).optional(),
  })
  .refine((v) => v.agent === 'explain' || v.question.length > 0, { message: 'Please type a question', path: ['question'] });
export type AskDto = z.infer<typeof askSchema>;
