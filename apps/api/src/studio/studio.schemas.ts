import { z } from 'zod';
import { lessonSchema } from '../content/content.types';

export const generateSchema = z.object({
  track: z.enum(['html', 'css', 'javascript', 'python']),
  topic: z.string().trim().min(3).max(200),
  ageBand: z.enum(['7-12', '13-17', 'adult']).optional(),
  outline: z.string().trim().max(2000).optional(),
});
export type GenerateDto = z.infer<typeof generateSchema>;

/** A manual draft or an edit. The full lesson schema applies, so real-life text and a "why" on every step are required. */
export const saveSchema = z.object({ content: lessonSchema });
export type SaveDto = z.infer<typeof saveSchema>;

export const rejectSchema = z.object({ note: z.string().trim().min(3).max(500) });
export type RejectDto = z.infer<typeof rejectSchema>;

/** What the AI returns: no id or order yet. The API assigns them. */
export const aiLessonSchema = lessonSchema.omit({ id: true, order: true });

export const rollbackSchema = z.object({ versionId: z.number().int().positive(), reason: z.string().trim().min(3).max(200) }).strict();
