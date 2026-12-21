import { evaluate, weekStart } from '../src/competitions/challenges.logic';

describe('weekly challenges', () => {
  it('weeks start on Monday (UTC)', () => {
    expect(weekStart(new Date('2026-12-16T10:00:00Z')).toISOString().slice(0, 10)).toBe('2026-12-14'); // Wednesday
    expect(weekStart(new Date('2026-12-14T00:00:00Z')).toISOString().slice(0, 10)).toBe('2026-12-14');
    expect(weekStart(new Date('2026-12-20T23:59:59Z')).toISOString().slice(0, 10)).toBe('2026-12-14'); // Sunday
  });
  it('caps progress at the target and marks done', () => {
    const r = evaluate({ lessons: 5, steps: 3, activeDays: 3, perfectQuizzes: 0 });
    expect(r.find((c) => c.key === 'finish-2')).toMatchObject({ progress: 2, done: true });
    expect(r.find((c) => c.key === 'steps-15')).toMatchObject({ progress: 3, done: false });
    expect(r.find((c) => c.key === 'days-3')?.done).toBe(true);
    expect(r.find((c) => c.key === 'quiz-2')?.done).toBe(false);
  });
});
