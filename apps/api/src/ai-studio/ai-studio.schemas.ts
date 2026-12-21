import { z } from 'zod';

export const chatSchema = z.object({
  /** What the learner tells their helper to be. Kept short so it stays a lesson about instructions, not a way around the rules. */
  persona: z.string().trim().max(600).default(''),
  message: z.string().trim().min(1).max(400),
});
export type ChatDto = z.infer<typeof chatSchema>;
