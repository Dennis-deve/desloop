import { z } from 'zod';

export const postSchema = z.object({ phraseId: z.number().int().min(0).optional(), text: z.string().max(600).optional() }).strict();
export const reportSchema = z.object({ reason: z.string().trim().min(2).max(200) }).strict();
export const consentSchema = z.object({ enabled: z.boolean() }).strict();
export const sellerSchema = z.object({ legalName: z.string().trim().min(2).max(120), confirm18: z.boolean() }).strict();
export const listingSchema = z.object({
  title: z.string().trim().min(3).max(80),
  description: z.string().trim().min(10).max(1000),
  licence: z.enum(['personal-use', 'classroom-use', 'cc-by', 'cc0']),
  priceMinor: z.number().int().min(0).max(100_000_000),
  files: z.record(z.string().max(100), z.string().max(100_000)),
}).strict();
export const noteSchema = z.object({ note: z.string().trim().max(300).optional() }).strict();
export const decisionSchema = z.object({ ok: z.boolean() }).strict();
export const ventureSchema = z.object({
  name: z.string().trim().min(2).max(80),
  pitch: z.string().trim().min(10).max(600),
  checklist: z.record(z.string(), z.boolean()).default({}),
}).strict();
export const mentorSchema = z.object({ expertise: z.string().trim().min(5).max(300), conflicts: z.string().trim().min(2).max(300), confirm18: z.boolean() }).strict();
export const introSchema = z.object({ mentorId: z.string().uuid(), message: z.string().trim().min(5).max(500), shareEmail: z.boolean().default(false) }).strict();
export const answerSchema = z.object({ accept: z.boolean() }).strict();
export const payoutSchema = z.object({ bankCode: z.string().trim().min(2).max(20), accountNumber: z.string().regex(/^\d{6,20}$/, 'Account number must be digits only') }).strict();
export const joinSchema = z.object({ acceptTerms: z.boolean() }).strict();
export const paySchema = z.object({ currency: z.string().length(3), note: z.string().trim().max(200).optional() }).strict();
export const leaderSchema = z.object({ statement: z.string().trim().min(10).max(500), confirm18: z.boolean() }).strict();
export const clubSchema = z.object({
  name: z.string().trim().min(3).max(60), blurb: z.string().trim().min(10).max(300),
  band: z.enum(['7-12', '13-17', 'adult']), coLeaderEmail: z.string().trim().toLowerCase().email(),
}).strict();
export const memberDecisionSchema = z.object({ to: z.enum(['member', 'declined', 'removed']) }).strict();
export const clubDecisionSchema = z.object({ to: z.enum(['active', 'suspended']) }).strict();
export const agentSchema = z.object({
  name: z.string().trim().min(3).max(60), purpose: z.string().trim().min(10).max(300),
  instructions: z.string().trim().min(20).max(600), greeting: z.string().trim().min(3).max(200),
  licence: z.enum(['personal-use', 'classroom-use', 'cc-by', 'cc0']), priceMinor: z.number().int().min(0).max(100_000_000),
}).strict();
export const agentRunSchema = z.object({ message: z.string().trim().min(1).max(1000) }).strict();
export const investorApplySchema = z.object({
  firm: z.string().trim().min(2).max(120), focus: z.string().trim().min(5).max(300), evidence: z.string().trim().min(10).max(500),
  conflicts: z.string().trim().min(2).max(300), confirm18: z.boolean(),
}).strict();
export const investorIntroSchema = z.object({ investorId: z.string().uuid(), message: z.string().trim().min(5).max(500), shareEmail: z.boolean().default(false) }).strict();
export const talentSchema = z.object({ headline: z.string().trim().min(5).max(120), skills: z.string().trim().min(2).max(300), visible: z.boolean() }).strict();
export const recruiterSchema = z.object({ company: z.string().trim().min(2).max(120), purpose: z.string().trim().min(10).max(300), confirm18: z.boolean() }).strict();
export const talentContactSchema = z.object({ talentId: z.string().uuid(), message: z.string().trim().min(5).max(500) }).strict();
export const talentAnswerSchema = z.object({ accept: z.boolean(), shareEmail: z.boolean().default(false) }).strict();

export const eventSchema = z.object({
  title: z.string().trim().min(3).max(120),
  tagline: z.string().trim().max(200).default(''),
  startsAt: z.string().datetime(),
  venue: z.string().trim().max(200).default(''),
  mapUrl: z.string().url().max(500).startsWith('https://').optional(),
  whatsapp: z.string().trim().regex(/^\+?[0-9]{8,15}$/).optional(),
  packages: z.array(z.object({
    name: z.string().trim().min(2).max(80),
    priceMinor: z.number().int().min(0).max(100_000_000),
    wasMinor: z.number().int().min(0).max(100_000_000).optional(),
    perks: z.array(z.string().trim().min(1).max(120)).max(8).default([]),
    best: z.boolean().default(false),
  }).strict()).min(1).max(5),
}).strict();
export const eventPublishSchema = z.object({ published: z.boolean() }).strict();
export const eventRegisterSchema = z.object({
  packageId: z.string().uuid(),
  mode: z.enum(['in_person', 'online']),
  name: z.string().trim().min(2).max(100),
  phone: z.string().trim().regex(/^\+?[0-9 ]{8,16}$/),
  email: z.string().trim().email().max(200).optional(),
}).strict();
export const eventFeedbackSchema = z.object({
  rating: z.number().int().min(1).max(5),
  message: z.string().trim().min(3).max(1000),
  name: z.string().trim().max(100).optional(),
  contact: z.string().trim().max(120).optional(),
}).strict();
