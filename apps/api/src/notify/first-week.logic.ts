/** The first-week checklist: a few small wins that turn a new sign-up into a learner who comes back. Pure rules, easy to test. */
export interface FirstWeekInput {
  adult: boolean;
  ageDays: number;      // days since the account was made
  lessonsDone: number;
  learnDays: number;    // different days they learned on
  projects: number;     // projects saved
  remindersOn: boolean;
  shareOn: boolean;     // adults: public projects page on
}
export interface FirstWeekStep { key: 'lesson' | 'project' | 'second-day' | 'reminders' | 'three-lessons' | 'share' | 'three-days'; title: string; hint: string; done: boolean }
export interface FirstWeek { active: boolean; steps: FirstWeekStep[]; doneCount: number; next: FirstWeekStep | null }

export const FIRST_WEEK_DAYS = 14;

export function firstWeek(i: FirstWeekInput): FirstWeek {
  const kid = !i.adult;
  const steps: FirstWeekStep[] = [
    { key: 'lesson', title: 'Finish your first lesson', hint: kid ? 'It is short and it is free. You will make something real.' : 'Ten minutes. Free. You will make something real.', done: i.lessonsDone >= 1 },
    { key: 'project', title: 'Make your first project', hint: kid ? 'Build something in a lesson practical and it shows up for your parent to see.' : 'Build something in a lesson practical. It is saved to your projects.', done: i.projects >= 1 },
    { key: 'second-day', title: 'Come back on a second day', hint: 'Learning a little each day beats a long session once.', done: i.learnDays >= 2 },
    { key: 'reminders', title: 'Turn on reminders', hint: kid ? 'Ask a grown-up to turn them on in Settings. They are gentle and work offline.' : 'In Settings. They are gentle and work offline.', done: i.remindersOn },
    { key: 'three-lessons', title: 'Finish three lessons', hint: 'Three is where it starts to click.', done: i.lessonsDone >= 3 },
    i.adult
      ? { key: 'share', title: 'Share your projects page', hint: 'Show a friend or an employer what you built. You can switch it off any time.', done: i.shareOn }
      : { key: 'three-days', title: 'Learn on three different days', hint: 'Keep your spark glowing.', done: i.learnDays >= 3 },
  ];
  const doneCount = steps.filter((s) => s.done).length;
  const next = steps.find((s) => !s.done) ?? null;
  return { active: i.ageDays <= FIRST_WEEK_DAYS && next !== null, steps, doneCount, next };
}
