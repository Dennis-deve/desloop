import { LESSONS, CONTENT_VERSION } from '../src/content/lessons';
import { stepSchema } from '../src/content/content.types';

describe('lesson exercise validation rules', () => {
  const base = { type: 'try', title: 'Heading', instructions: 'Make a heading', starter: '', mustContain: ['hello'], why: 'Headings help people read a page.' };

  it('keeps older text-only exercises valid', () => {
    expect(stepSchema.safeParse(base).success).toBe(true);
  });

  it('validates optional HTML rules and rejects invalid tags', () => {
    const validation = { kind: 'html', elements: [{ tag: 'h1', textIncludes: 'hello', requireClosingTag: true }] };
    expect(stepSchema.safeParse({ ...base, validation }).success).toBe(true);
    expect(stepSchema.safeParse({ ...base, validation: { kind: 'html', elements: [{ tag: '<h1>' }] } }).success).toBe(false);
    expect(stepSchema.safeParse({ ...base, validation: { kind: 'html', elements: [] } }).success).toBe(false);
  });

  it('validates CSS rules and rejects invalid selectors or empty rules', () => {
    const validation = { kind: 'css', declarations: [{ selector: 'h1', property: 'color', value: 'red' }] };
    expect(stepSchema.safeParse({ ...base, validation }).success).toBe(true);
    expect(stepSchema.safeParse({ ...base, validation: { kind: 'css', declarations: [{ selector: 'h1, p', property: 'color', value: 'red' }] } }).success).toBe(false);
    expect(stepSchema.safeParse({ ...base, validation: { kind: 'css', declarations: [] } }).success).toBe(false);
  });

  it('ships structural rules for both introductory CSS exercises', () => {
    const lesson = LESSONS.find((item) => item.id === 'css-colors')!;
    const exercises = lesson.steps.filter((step) => step.type === 'try');
    expect(exercises).toHaveLength(2);
    for (const step of exercises) {
      expect(stepSchema.safeParse(step).success).toBe(true);
      if (step.type === 'try') expect(step.validation?.kind).toBe('css');
    }
  });

  it('ships structural rules for both introductory HTML exercises', () => {
    const first = LESSONS.find((lesson) => lesson.id === 'html-intro')!;
    const exercises = first.steps.filter((step) => step.type === 'try');
    expect(exercises).toHaveLength(2);
    for (const step of exercises) {
      expect(stepSchema.safeParse(step).success).toBe(true);
      if (step.type === 'try') expect(step.validation?.kind).toBe('html');
    }
  });
  it('keeps practical steps while publishing a newer content version', () => {
    const practical = LESSONS.flatMap((lesson) => lesson.steps).find((step) => step.type === 'practical');
    expect(practical).toBeDefined();
    const parsed = stepSchema.parse(practical);
    expect(parsed.type).toBe('practical');
    if (parsed.type === 'practical') expect(parsed.options.some((option) => option.tool === 'inapp')).toBe(true);
    expect(CONTENT_VERSION).toBeGreaterThan(4);
  });

});
