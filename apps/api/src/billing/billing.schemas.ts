import { z } from 'zod';

export const checkoutSchema = z.object({ planId: z.string().regex(/^[a-z0-9-]+$/).max(64) }); // price is never accepted from the browser
export const verifySchema = z.object({ reference: z.string().regex(/^dl_[A-Za-z0-9_-]{10,80}$/) });
export type CheckoutDto = z.infer<typeof checkoutSchema>;
export type VerifyDto = z.infer<typeof verifySchema>;
