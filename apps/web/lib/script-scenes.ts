// Turns the Video script writer's text into scenes, and works out how long each scene lasts. Plain code so it can be tested.
export interface Scene { kind: 'hook' | 'scene' | 'recap' | 'try'; title: string; narration: string; onScreen: string; shot: string; seconds: number; emoji: string }

const EMOJI: [RegExp, string][] = [
  [/phone|mobile|app/i, '📱'], [/computer|laptop|screen/i, '💻'], [/seed|plant|grow|tree|farm/i, '🌱'], [/map|ghana|africa|country/i, '🗺️'], [/money|cedi|shop|market|price/i, '💰'],
  [/circuit|battery|wire|led|electric/i, '🔌'], [/robot|machine/i, '🤖'], [/code|program|python|script/i, '👩‍💻'], [/brain|think|idea|question/i, '💡'], [/book|read|school|class/i, '📚'],
  [/lock|password|safe|secure|hack/i, '🔒'], [/net|web|internet|wifi|cloud/i, '🌐'], [/game|play/i, '🎮'], [/sound|music|voice|audio/i, '🔊'], [/picture|photo|art|draw|colour|color/i, '🎨'],
  [/chart|graph|data|number|count/i, '📊'], [/team|people|friend|family|child|kid|student/i, '🧑‍🤝‍🧑'], [/star|win|success|celebrate/i, '⭐'],
];
const SPARE = ['✨', '🚀', '🔍', '🧩', '🎯', '🌟'];
export const emojiFor = (shot: string, index: number): string => EMOJI.find(([re]) => re.test(shot))?.[1] ?? SPARE[index % SPARE.length];

/** Reading time at a calm teaching pace: about 2.4 words a second, never under 3 seconds. */
export const secondsFor = (text: string): number => Math.max(3, Math.min(30, Math.round((text.trim().split(/\s+/).filter(Boolean).length / 2.4) * 10) / 10 + 0.8));

const LABEL = /^\s*(?:\*\*)?\s*(hook|scene\s*\d+|narration|on[\s-]?screen|shot|recap|try it)\s*(?:\*\*)?\s*[:\-–]\s*(?:\*\*)?\s*(.*)$/i;

/** Reads the script. It is forgiving about bold marks, numbering and missing lines, because the writer is an AI. */
export function parseScript(text: string): Scene[] {
  const out: Scene[] = [];
  let cur: Scene | null = null; let field: 'narration' | 'onScreen' | 'shot' | 'title' | null = null;
  const start = (kind: Scene['kind'], title: string, firstField: typeof field = 'title') => { cur = { kind, title, narration: '', onScreen: '', shot: '', seconds: 0, emoji: '' }; out.push(cur); field = firstField; };
  const add = (f: NonNullable<typeof field>, v: string) => { if (!cur || !v.trim()) return; cur[f] = (cur[f] ? cur[f] + ' ' : '') + v.trim().replace(/\*\*/g, ''); };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/^[#>\s]+/, '').trimEnd();
    if (!line.trim() || /^-{3,}$/.test(line.trim())) continue;
    const m = LABEL.exec(line);
    if (!m) { if (cur && field) add(field, line); continue; }
    const key = m[1].toLowerCase().replace(/\s+/g, ' '); const val = m[2];
    if (key === 'hook') { start('hook', 'Welcome', 'narration'); add('narration', val); cur!.onScreen = val.slice(0, 80); }
    else if (key.startsWith('scene')) start('scene', val.replace(/\*\*/g, '').trim() || key[0].toUpperCase() + key.slice(1));
    else if (key === 'recap') { start('recap', 'Recap', 'narration'); add('narration', val); }
    else if (key === 'try it') { start('try', 'Try it', 'narration'); add('narration', val); }
    else {
      if (!cur) start('scene', 'Scene');
      field = key === 'narration' ? 'narration' : key === 'shot' ? 'shot' : 'onScreen'; add(field, val);
    }
  }
  return out.filter((s) => s.narration || s.onScreen).map((s, i) => {
    const narration = s.narration || s.onScreen;
    const onScreen = s.onScreen || (s.kind === 'scene' ? s.title : s.narration).slice(0, 90);
    return { ...s, narration, onScreen, seconds: secondsFor(narration), emoji: emojiFor(`${s.shot} ${s.title} ${onScreen}`, i) };
  });
}

/** Breaks text into lines no wider than `max` characters, for drawing on a canvas. */
export function wrap(text: string, max: number): string[] {
  const lines: string[] = []; let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (line && (line + ' ' + word).length > max) { lines.push(line); line = word; } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines;
}
