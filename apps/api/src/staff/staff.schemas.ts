import { z } from 'zod';
export const appointSchema = z.object({ email: z.string().trim().toLowerCase().email(), role: z.enum(['moderator', 'safeguarding_lead']) }).strict();
export const removeSchema = z.object({ role: z.enum(['moderator', 'safeguarding_lead']) }).strict();
export const manualCaseSchema = z.object({ summary: z.string().trim().min(10).max(400), band: z.enum(['7-12', '13-17', 'adult']).optional() }).strict();
export const noteSchema = z.object({ body: z.string().trim().min(2).max(2000) }).strict();
export const decideSchema = z.object({ outcome: z.enum(['close', 'close_and_suspend']), decision: z.string().trim().min(10).max(1000) }).strict();
