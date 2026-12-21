import { z } from 'zod';

export const createChildSchema = z.object({
  displayName: z.string().trim().min(1).max(60),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_]{3,30}$/, 'Use 3 to 30 letters, numbers or underscores'),
  // Short enough for a young child to type; the sign-in lockout is what protects it.
  password: z.string().min(6, 'Password must be at least 6 characters').max(128),
  // Only an age band is stored, not a date of birth.
  ageBand: z.enum(['7-12', '13-17']),
});

export const resetChildPasswordSchema = z.object({
  password: z.string().min(6).max(128),
});

export type CreateChildDto = z.infer<typeof createChildSchema>;
export type ResetChildPasswordDto = z.infer<typeof resetChildPasswordSchema>;
