/** Pure rules for learning nudges, so they are easy to read and test. Tone is warm and about what the learner can make, never guilt. */

export interface NudgeInput {
  name: string;               // first name
  adult: boolean;
  streak: number;             // current days in a row (counts today if they already learned)
  learnedToday: boolean;
  daysSinceLast: number | null; // null = never learned
  doneThisWeek: number;
  nextTitle: string | null;   // next lesson title
  build: string | null;       // what the next lesson lets them build
  localHour: number;          // 0-23 in the learner's time
  locked: 'payment_required' | null; // the next course needs a plan
  firstWeekNext?: { title: string; hint: string } | null; // the next first-week step in the learner's first 7 days (not the first lesson: the build nudge covers that)
}
export interface Nudge { kind: 'streak' | 'build' | 'firstweek' | 'progress' | 'comeback' | 'plan'; title: string; body: string }

export function inQuietHours(hour: number, start: number, end: number): boolean {
  return start === end ? false : start < end ? hour >= start && hour < end : hour >= start || hour < end;
}

/** Up to three candidates for today, most useful first. The caller applies the daily cap, quiet hours and de-duplication. */
export function nudgesFor(i: NudgeInput): Nudge[] {
  const out: Nudge[] = [];
  const kid = !i.adult;
  if (i.streak >= 2 && !i.learnedToday && i.localHour >= 15) {
    out.push({
      kind: 'streak',
      title: kid ? `Your ${i.streak}-day spark is glowing ✨` : `${i.streak} days in a row`,
      body: kid ? `A 10-minute lesson today keeps your spark going, ${i.name}.` : `A short session today keeps your ${i.streak}-day streak alive, ${i.name}.`,
    });
  }
  if (i.nextTitle && i.build && !i.learnedToday) {
    out.push({
      kind: 'build',
      title: kid ? 'Something fun to make today' : 'Build something today',
      body: `${i.nextTitle}: ${i.build}`.slice(0, 160),
    });
  }
  if (i.firstWeekNext && !i.learnedToday) {
    out.push({ kind: 'firstweek', title: kid ? `Next in your first week: ${i.firstWeekNext.title}` : `First week: ${i.firstWeekNext.title}`, body: i.firstWeekNext.hint.slice(0, 160) });
  }
  if (i.doneThisWeek > 0) {
    out.push({
      kind: 'progress',
      title: `${i.doneThisWeek} lesson${i.doneThisWeek === 1 ? '' : 's'} done this week 🎉`,
      body: i.nextTitle ? `Nice work, ${i.name}. Next up: ${i.nextTitle}.` : `Nice work, ${i.name}. Time to start a project of your own!`,
    });
  }
  if (i.daysSinceLast !== null && i.daysSinceLast >= 3) {
    out.push({
      kind: 'comeback',
      title: kid ? 'Your projects miss you' : 'Pick up where you left off',
      body: i.nextTitle ? `Ready when you are, ${i.name}. ${i.nextTitle} takes about 10 minutes.` : `Ready when you are, ${i.name}.`,
    });
  }
  if (i.locked === 'payment_required') {
    out.push({
      kind: 'plan',
      title: 'Ready for your next course?',
      body: kid ? `${i.name} has finished the free course. A parent can choose a plan to keep going.` : `You finished the free course, ${i.name}. Choose a plan to keep learning.`,
    });
  }
  return out;
}
