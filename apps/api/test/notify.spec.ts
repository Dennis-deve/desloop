import { inQuietHours, nudgesFor, NudgeInput } from '../src/notify/notify.logic';

const base: NudgeInput = { name: 'Amina', adult: false, streak: 0, learnedToday: false, daysSinceLast: 0, doneThisWeek: 0, nextTitle: 'CSS: colours', build: 'a colourful card for your school', localHour: 16, locked: null };

describe('nudge rules', () => {
  it('warns about a streak only when there is one to keep, nothing learned today, and it is afternoon', () => {
    expect(nudgesFor({ ...base, streak: 4 }).map((n) => n.kind)).toContain('streak');
    expect(nudgesFor({ ...base, streak: 1 }).map((n) => n.kind)).not.toContain('streak');
    expect(nudgesFor({ ...base, streak: 4, learnedToday: true }).map((n) => n.kind)).not.toContain('streak');
    expect(nudgesFor({ ...base, streak: 4, localHour: 9 }).map((n) => n.kind)).not.toContain('streak');
  });
  it('tells a child what they could build, and is warm rather than guilt-tripping', () => {
    const all = nudgesFor({ ...base, streak: 5, daysSinceLast: 4, doneThisWeek: 2 });
    expect(all.find((n) => n.kind === 'build')!.body).toContain('a colourful card');
    for (const n of all) expect(`${n.title} ${n.body}`).not.toMatch(/lose|miss out|disappoint|fail|behind|last chance/i);
  });
  it('invites the learner back after three quiet days, and points to a plan after the free course', () => {
    expect(nudgesFor({ ...base, daysSinceLast: 5 }).map((n) => n.kind)).toContain('comeback');
    expect(nudgesFor({ ...base, daysSinceLast: 1 }).map((n) => n.kind)).not.toContain('comeback');
    const plan = nudgesFor({ ...base, nextTitle: null, build: null, locked: 'payment_required' });
    expect(plan.map((n) => n.kind)).toEqual(['plan']);
    expect(plan[0].body).toMatch(/parent/i);
    expect(nudgesFor({ ...base, adult: true, nextTitle: null, build: null, locked: 'payment_required' })[0].body).not.toMatch(/parent/i);
  });
  it('handles quiet hours that wrap past midnight', () => {
    expect(inQuietHours(22, 20, 7)).toBe(true);
    expect(inQuietHours(3, 20, 7)).toBe(true);
    expect(inQuietHours(12, 20, 7)).toBe(false);
    expect(inQuietHours(7, 20, 7)).toBe(false);
    expect(inQuietHours(5, 5, 5)).toBe(false);
  });
});

import { firstWeek } from '../src/notify/first-week.logic';
describe('first week', () => {
  const fresh = { adult: false, ageDays: 0, lessonsDone: 0, learnDays: 0, projects: 0, remindersOn: false, shareOn: false };
  it('starts with the first lesson and moves on as things are done', () => {
    expect(firstWeek(fresh).next!.key).toBe('lesson');
    expect(firstWeek({ ...fresh, lessonsDone: 1 }).next!.key).toBe('project');
    expect(firstWeek({ ...fresh, lessonsDone: 1, projects: 1, learnDays: 2 }).next!.key).toBe('reminders');
  });
  it('differs for adults and stops after two weeks or when done', () => {
    expect(firstWeek({ ...fresh, adult: true }).steps.map((s) => s.key)).toContain('share');
    expect(firstWeek(fresh).steps.map((s) => s.key)).toContain('three-days');
    expect(firstWeek({ ...fresh, ageDays: 15 }).active).toBe(false);
    const done = firstWeek({ ...fresh, lessonsDone: 3, projects: 1, learnDays: 3, remindersOn: true });
    expect(done.active).toBe(false); expect(done.doneCount).toBe(6);
  });
  it('adds one gentle nudge for the next step in the first seven days, never guilt', () => {
    const base = { name: 'Amina', adult: false, streak: 0, learnedToday: false, daysSinceLast: 0, doneThisWeek: 0, nextTitle: null, build: null, localHour: 16, locked: null } as const;
    const n = nudgesFor({ ...base, firstWeekNext: { title: 'Make your first project', hint: 'Build something in a lesson practical.' } });
    expect(n[0].kind).toBe('firstweek'); expect(n[0].title).toMatch(/first project/);
    expect(`${n[0].title} ${n[0].body}`).not.toMatch(/lose|miss out|fail|behind|last chance/i);
    expect(nudgesFor({ ...base, learnedToday: true, firstWeekNext: { title: 'x', hint: 'y' } })).toHaveLength(0);
    expect(nudgesFor({ ...base })).toHaveLength(0);
  });
});
