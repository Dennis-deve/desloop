import { z } from 'zod';

export const subscribeSchema = z.object({
  endpoint: z.string().url().max(1000).startsWith('https://'),
  keys: z.object({ p256dh: z.string().min(10).max(200), auth: z.string().min(10).max(100) }).strict(),
}).strict();
export const unsubscribeSchema = z.object({ endpoint: z.string().url().max(1000) }).strict();
export const prefsSchema = z.object({
  nudges: z.boolean(), push: z.boolean(),
  dailyCap: z.number().int().min(0).max(5),
  quietStart: z.number().int().min(0).max(23), quietEnd: z.number().int().min(0).max(23),
  tzOffsetMin: z.number().int().min(-840).max(840),
  /** Email and text messages are for adults and parents only. A child's settings ignore these. */
  email: z.boolean().default(true),
  sms: z.boolean().default(false),
  phone: z.string().regex(/^\+[1-9]\d{7,14}$/, 'Use the full number with the country code, like +233201234567').nullable().default(null),
  leaderboard: z.boolean().default(false),
}).strict();
