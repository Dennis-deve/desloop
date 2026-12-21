/** Weekly challenges. Personal goals against the learner's own activity: nobody is ranked against other children. */
export interface WeekActivity { lessons: number; steps: number; activeDays: number; perfectQuizzes: number }
export interface ChallengeDef { key: string; title: string; why: string; emoji: string; target: number; of: keyof WeekActivity; unit: string }

export const CHALLENGES: ChallengeDef[] = [
  { key: 'finish-2', emoji: '🏁', title: 'Finish 2 lessons', why: 'Finishing things is a real skill. Engineers ship work one piece at a time.', target: 2, of: 'lessons', unit: 'lessons' },
  { key: 'steps-15', emoji: '👣', title: 'Take 15 learning steps', why: 'Small steps add up, the same way a farmer plants one row at a time.', target: 15, of: 'steps', unit: 'steps' },
  { key: 'days-3', emoji: '📅', title: 'Learn on 3 different days', why: 'Practising a little often helps your brain remember more than one long session.', target: 3, of: 'activeDays', unit: 'days' },
  { key: 'quiz-2', emoji: '🎯', title: 'Get 2 quizzes 100% right', why: 'Checking your own understanding is how experts find and fix what they missed.', target: 2, of: 'perfectQuizzes', unit: 'quizzes' },
];

/** Monday 00:00 UTC of the week containing `d`. */
export function weekStart(d: Date): Date {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dow = (x.getUTCDay() + 6) % 7; // Monday = 0
  x.setUTCDate(x.getUTCDate() - dow);
  return x;
}

export function evaluate(a: WeekActivity) {
  return CHALLENGES.map((c) => {
    const progress = Math.min(a[c.of], c.target);
    return { key: c.key, emoji: c.emoji, title: c.title, why: c.why, target: c.target, unit: c.unit, progress, done: progress >= c.target };
  });
}
