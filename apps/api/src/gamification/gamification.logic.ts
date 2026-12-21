/** Pure rules, so they are easy to read and test. All derived from real progress; nothing is stored or invented. */

export interface Activity {
  completedLessons: number;
  stepsDone: number;
  correctQuizzes: number; // distinct quiz ids answered correctly at least once
  activeDays: string[];  // 'YYYY-MM-DD', distinct, any order
}

export const XP = { perStep: 5, perLesson: 50, perQuiz: 10 } as const;

export function xpOf(a: Activity): number {
  return a.stepsDone * XP.perStep + a.completedLessons * XP.perLesson + a.correctQuizzes * XP.perQuiz;
}

/** Level n needs 100 * n * (n - 1) / 2 XP: 0, 100, 300, 600, 1000, ... gentle early, slower later. */
export function levelOf(xp: number) {
  let level = 1;
  while (xp >= (100 * (level + 1) * level) / 2) level++;
  const floor = (100 * level * (level - 1)) / 2;
  const next = (100 * (level + 1) * level) / 2;
  return { level, xpIntoLevel: xp - floor, xpForNext: next - floor };
}

const dayMs = 86_400_000;
const toDay = (d: string) => Date.parse(d + 'T00:00:00Z');

/** Consecutive days of activity ending today or yesterday. Missing today does not break a streak until tomorrow ends. */
export function streakOf(days: string[], today: string): { current: number; best: number } {
  const set = [...new Set(days)].sort();
  let best = 0, run = 0, prev = NaN;
  for (const d of set) {
    const t = toDay(d);
    run = t - prev === dayMs ? run + 1 : 1;
    best = Math.max(best, run);
    prev = t;
  }
  let current = 0;
  const last = set[set.length - 1];
  if (last && toDay(today) - toDay(last) <= dayMs) current = run;
  return { current, best };
}

export interface Badge { key: string; name: string; description: string; earned: boolean }

export function badgesOf(a: Activity, streakBest: number): Badge[] {
  const defs: [string, string, string, boolean][] = [
    ['first-step', 'First step', 'Finish your first step.', a.stepsDone >= 1],
    ['first-lesson', 'Lesson finisher', 'Finish a whole lesson.', a.completedLessons >= 1],
    ['three-lessons', 'Triple threat', 'Finish 3 lessons.', a.completedLessons >= 3],
    ['quiz-whiz', 'Quiz whiz', 'Get 3 different quiz questions right.', a.correctQuizzes >= 3],
    ['streak-3', 'On a roll', 'Learn 3 days in a row.', streakBest >= 3],
    ['streak-7', 'Week warrior', 'Learn 7 days in a row.', streakBest >= 7],
  ];
  return defs.map(([key, name, description, earned]) => ({ key, name, description, earned }));
}
