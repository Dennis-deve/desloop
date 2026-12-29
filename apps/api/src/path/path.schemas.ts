import { z } from 'zod';

export const planSchema = z.object({ courseIds: z.array(z.string().regex(/^[a-z0-9-]+$/)).min(1).max(40) }).strict();
export const courseSchema = z.object({
  title: z.string().trim().min(3).max(120),
  summary: z.string().trim().max(400).default(''),
  position: z.number().int().min(1).max(1000),
  audience: z.enum(['kids', 'adult', 'all']).default('all'),
  free: z.boolean().default(false),
  weeks: z.number().int().min(1).max(52).default(4),
  active: z.boolean().default(true),
  kind: z.enum(['path', 'tool']).optional(),
  toolKey: z.string().regex(/^[a-z0-9-]+$/).max(40).nullable().optional(),
}).strict();
