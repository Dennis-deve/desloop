/** Creator Studio: stories, scripts, posts and announcements with guided sections and a clear checklist. Pure and testable. */
export interface Section { key: string; label: string; prompt: string; text: string }
export interface Piece { template: string; title: string; sections: Section[] }
export const FILE = 'creator.json';
export const isPiece = (files: Record<string, string>) => FILE in files;

export interface Template { key: string; name: string; emoji: string; blurb: string; why: string; adultOnly?: boolean; sections: Omit<Section, 'text'>[]; limit?: number }

export const TEMPLATES: Template[] = [
  { key: 'story', name: 'Story', emoji: '📖', blurb: 'A beginning, a middle and an ending.', why: 'Stories are how people explain ideas, sell products and remember lessons. Games, films and adverts all start as a story.',
    sections: [
      { key: 'start', label: 'Beginning', prompt: 'Who is your main character, where are they, and what do they want?' },
      { key: 'middle', label: 'Middle', prompt: 'What problem gets in the way? What do they try?' },
      { key: 'end', label: 'Ending', prompt: 'How does it end? What did the character learn?' },
    ] },
  { key: 'script', name: 'Video script', emoji: '🎬', blurb: 'Hook, main points and a call to action.', why: 'Every explainer, tutorial and advert video starts as a script. The first few seconds decide whether people keep watching.',
    sections: [
      { key: 'hook', label: 'Hook (first 15 seconds)', prompt: 'Say something surprising or ask a question that makes people want to keep watching.' },
      { key: 'body', label: 'Main points', prompt: 'Explain your idea in three short points. Give one example for each.' },
      { key: 'cta', label: 'Call to action', prompt: 'What should the viewer do next? Subscribe, try it, share it, visit a shop?' },
    ] },
  { key: 'post', name: 'Social post', emoji: '📣', blurb: 'Say it clearly in 280 characters.', why: 'Short posts reach more people when they are clear. Writing tight is a skill every business and campaign needs.', limit: 280,
    sections: [{ key: 'post', label: 'Your post', prompt: 'One idea, in plain words. Do not share private details such as addresses or phone numbers.' }] },
  { key: 'announce', name: 'Business announcement', emoji: '📢', blurb: 'Tell customers what, when and where.', why: 'Shops, churches, schools and clubs all need clear announcements. People act when they know exactly what, when and where.', adultOnly: true,
    sections: [
      { key: 'what', label: 'What is happening?', prompt: 'One sentence a stranger could understand.' },
      { key: 'when', label: 'When and where?', prompt: 'Date, time and place, or how to order.' },
      { key: 'action', label: 'What should people do?', prompt: 'Call, visit, order, register. Make the next step obvious.' },
    ] },
];

const s = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : '');
export const MAX_SECTION = 4000;

/** Anything, even a damaged file, becomes a safe piece. Sections always follow the template. */
export function parsePiece(raw: unknown): Piece {
  let o: any = raw;
  if (typeof raw === 'string') { try { o = JSON.parse(raw); } catch { o = {}; } }
  const t = TEMPLATES.find((x) => x.key === o?.template) ?? TEMPLATES[0];
  const have = new Map<string, string>(Array.isArray(o?.sections) ? o.sections.map((x: any) => [s(x?.key, 20), s(x?.text, MAX_SECTION)] as [string, string]) : []);
  return { template: t.key, title: s(o?.title, 80), sections: t.sections.map((x) => ({ ...x, text: have.get(x.key) ?? '' })) };
}
export const newPiece = (key: string): Piece => parsePiece({ template: key, title: TEMPLATES.find((t) => t.key === key)?.name ?? 'My piece' });

export interface Stats { words: number; sentences: number; characters: number; minutesToRead: number; minutesToSpeak: number; grade: number | null }
const syllables = (w: string) => { const m = w.toLowerCase().replace(/[^a-z]/g, '').replace(/e$/, '').match(/[aeiouy]+/g); return Math.max(1, m ? m.length : 1); };

/** Words, sentences and a Flesch-Kincaid grade (a rough US school grade; null when there is too little text). */
export function stats(text: string): Stats {
  const words = (text.match(/[\p{L}\p{N}'’-]+/gu) ?? []);
  const sentences = Math.max(1, (text.match(/[.!?]+(\s|$)/g) ?? []).length || (words.length ? 1 : 0));
  const syl = words.reduce((n, w) => n + syllables(w), 0);
  const grade = words.length >= 30 ? Math.max(0, Math.round((0.39 * (words.length / sentences) + 11.8 * (syl / words.length) - 15.59) * 10) / 10) : null;
  return { words: words.length, sentences: words.length ? sentences : 0, characters: text.length, minutesToRead: Math.max(0, Math.round((words.length / 220) * 10) / 10), minutesToSpeak: Math.max(0, Math.round((words.length / 150) * 10) / 10), grade };
}

export interface Check { ok: boolean; text: string }
/** A clear checklist per template. Nothing here judges taste; it checks the things that make writing land. */
export function checklist(p: Piece): Check[] {
  const t = TEMPLATES.find((x) => x.key === p.template)!;
  const all = p.sections.map((x) => x.text).join('\n');
  const checks: Check[] = [{ ok: p.title.trim().length > 0, text: 'It has a title.' }];
  for (const sec of p.sections) checks.push({ ok: sec.text.trim().split(/\s+/).filter(Boolean).length >= (t.limit ? 3 : 10), text: `"${sec.label}" is filled in.` });
  if (t.limit) checks.push({ ok: all.length > 0 && all.length <= t.limit, text: `It fits in ${t.limit} characters (now ${all.length}).` });
  if (p.template === 'script') {
    const hook = p.sections[0].text.trim().split(/\s+/).filter(Boolean).length;
    checks.push({ ok: hook > 0 && hook <= 40, text: 'The hook is short enough to say in 15 seconds (about 40 words).' });
  }
  if (p.template === 'story') checks.push({ ok: /[?!]/.test(all) || /"[^"]+"/.test(all) || /“[^”]+”/.test(all), text: 'It has some speech or a surprise (a quote, ! or ?).' });
  if (p.template === 'announce') checks.push({ ok: /\d/.test(p.sections[1].text), text: 'It includes a date, time or number.' });
  return checks;
}

export function toText(p: Piece): string {
  return [p.title, ...p.sections.map((x) => (p.sections.length > 1 ? `${x.label}\n${x.text}` : x.text))].filter(Boolean).join('\n\n') + '\n';
}
