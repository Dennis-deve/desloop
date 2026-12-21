import { z } from 'zod';

/** Every teaching step says why it matters in real life. The content studio refuses lessons that leave this out. */
const why = z.string().trim().min(15).max(300);

const read = z.object({ type: z.literal('read'), title: z.string().min(1), body: z.string().min(1), why });
const tryIt = z.object({
  type: z.literal('try'),
  title: z.string().min(1),
  instructions: z.string().min(1),
  starter: z.string(),
  /** Every text here must appear in the learner's code (case-insensitive) for the step to count as done. */
  mustContain: z.array(z.string().min(1)).min(1),
  /** Optional structural checks. Legacy lessons keep their existing text-only checks. */
  validation: z.discriminatedUnion('kind', [
    z.object({
      kind: z.literal('html'),
      elements: z.array(z.object({
        tag: z.string().regex(/^[a-z][a-z0-9-]*$/),
        textIncludes: z.string().min(1).max(200).optional(),
        requireClosingTag: z.boolean().optional(),
      })).min(1).max(10),
    }),
    z.object({
      kind: z.literal('css'),
      declarations: z.array(z.object({
        selector: z.string().regex(/^[a-z][a-z0-9-]*$/),
        property: z.string().regex(/^[a-z][a-z0-9-]*$/),
        value: z.string().trim().min(1).max(100),
      })).min(1).max(10),
    }),
  ]).optional(),
  why,
});
const quiz = z
  .object({
    type: z.literal('quiz'),
    question: z.string().min(1),
    choices: z.array(z.string().min(1)).min(2).max(5),
    answer: z.number().int().min(0),
    explain: z.string().min(1),
  })
  .refine((q) => q.answer < q.choices.length, { message: 'answer must point at a choice' });

/** Hosts a video may come from. Anything else is refused so a lesson can never point a child at an unknown site. */
export const VIDEO_HOSTS = ['www.youtube.com', 'youtube.com', 'youtu.be', 'www.youtube-nocookie.com', 'player.vimeo.com', 'vimeo.com'];
export function isAllowedVideoUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' || u.username || u.password) return false;
    return VIDEO_HOSTS.includes(u.hostname) || /\.(mp4|webm)$/i.test(u.pathname);
  } catch { return false; }
}
/** A video step always carries a written transcript: it is what a learner reads with no data, and what a deaf learner needs. */
const video = z.object({
  type: z.literal('video'),
  title: z.string().min(1),
  url: z.string().url().max(500).refine(isAllowedVideoUrl, { message: 'Use an https YouTube or Vimeo link, or an https .mp4/.webm file' }),
  transcript: z.string().trim().min(40).max(6000),
  why,
});

export const stepSchema = z.union([read, tryIt, quiz, video]);
/** The big picture of a lesson, in words a 7-year-old and an adult can both use. */
export const realLifeSchema = z.object({
  whatItIs: z.string().trim().min(15).max(300),
  whatItDoes: z.string().trim().min(15).max(400),
  whereUsed: z.array(z.string().trim().min(3).max(120)).min(2).max(6),
  youCouldBuild: z.string().trim().min(10).max(300),
});
export type RealLife = z.infer<typeof realLifeSchema>;

export const lessonSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string().min(1),
  track: z.enum(['html', 'css', 'javascript', 'python']),
  order: z.number().int(),
  /** Which course this lesson belongs to. Left out means the first, free course. */
  course: z.string().regex(/^[a-z0-9-]+$/).optional(),
  minutes: z.number().int().positive(),
  realLife: realLifeSchema,
  steps: z.array(stepSchema).min(1),
});

export type Step = z.infer<typeof stepSchema>;
export type Lesson = z.infer<typeof lessonSchema>;
