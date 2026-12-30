import { z } from 'zod';
import { RESERVED_USERNAMES, USERNAME, normalizePhone } from '../common/phone';

export const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  // The main credentials: a username and a phone contact. The phone is where we send messages, and it can sign you in once confirmed.
  username: z.string().trim().toLowerCase().regex(USERNAME, 'Use 3 to 30 letters, numbers, dots, dashes or underscores, with at least one letter').refine((u) => !RESERVED_USERNAMES.has(u), 'That username is not available'),
  phone: z.string().trim().max(30).transform((v, ctx) => { const n = normalizePhone(v); if (!n) ctx.addIssue({ code: 'custom', message: 'Enter a phone number with its country code, like +233 20 123 4567, or start with 0 for Ghana' }); return n ?? ''; }),
  password: z.string().min(10, 'Password must be at least 10 characters').max(128),
  displayName: z.string().trim().min(1).max(80),
  // Students are never self-registered: a parent or school creates their accounts.
  role: z.enum(['parent', 'teacher', 'school_admin', 'adult_learner']),
  // Adults who learn for themselves must say they are 18 or older. Children never self-register.
  confirmAdult: z.boolean().optional(),
  // The code on a referral link. Unknown codes are ignored.
  referralCode: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{6,12}$/).optional(),
}).refine((d) => d.role !== 'adult_learner' || d.confirmAdult === true, { message: 'Adult learners must confirm they are 18 or older', path: ['confirmAdult'] });

export const loginSchema = z.object({
  identifier: z.string().trim().toLowerCase().min(3).max(254),
  password: z.string().min(1).max(128),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(20).max(200),
});

export type RegisterDto = z.infer<typeof registerSchema>;
export type LoginDto = z.infer<typeof loginSchema>;
export type RefreshDto = z.infer<typeof refreshSchema>;

export const mfaLoginSchema = z.object({ mfaToken: z.string().min(20).max(1000), code: z.string().trim().min(6).max(12) }).strict();
