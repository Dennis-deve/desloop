import { z } from 'zod';

export const AUDIENCES = ['all', 'parents', 'teachers', 'school_admins', 'children', 'adults'] as const;
const when = z.string().datetime({ offset: true });

export const announcementSchema = z.object({
  title: z.string().trim().min(3).max(80),
  body: z.string().trim().max(500).default(''),
  level: z.enum(['info', 'success', 'warning', 'maintenance']).default('info'),
  audience: z.enum(AUDIENCES).default('all'),
  startsAt: when.optional(),
  endsAt: when.nullable().optional(),
  active: z.boolean().default(true),
  /** Also drop it into each person's notifications (create only). */
  notify: z.boolean().default(false),
}).strict();
export type AnnouncementInput = z.infer<typeof announcementSchema>;

export const reasonSchema = z.object({ reason: z.string().trim().min(3).max(200) }).strict();
export const grantSchema = z.object({ days: z.number().int().min(1).max(366), reason: z.string().trim().min(3).max(200) }).strict();
