/** Design Studio: posters, logos and cards made from simple shapes, words and stickers. Pure and testable. */
export const W = 360, H = 480;
export type Kind = 'text' | 'rect' | 'circle' | 'sticker';
export interface Item { id: string; kind: Kind; x: number; y: number; w: number; h: number; fill: string; text: string; size: number }
export interface Doc { bg: string; items: Item[] }

export const FILE = 'design.json';
export const isDesign = (files: Record<string, string>) => FILE in files;
export const COLORS = ['#ef4444', '#f97316', '#facc15', '#22c55e', '#14b8a6', '#3b82f6', '#8b5cf6', '#ec4899', '#111827', '#ffffff'];
export const STICKERS = ['⭐', '❤️', '🌈', '🚀', '🦁', '🥭', '⚽', '🎉', '🌍', '💡', '🤖', '🎨'];
export const MAX_ITEMS = 60;

const clamp = (n: unknown, lo: number, hi: number, d: number) => { const v = typeof n === 'number' && Number.isFinite(n) ? n : d; return Math.min(hi, Math.max(lo, v)); };
const color = (c: unknown, d: string) => (typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c) ? c : d);

/** Turn anything (including a damaged or hand-edited file) into a safe document. */
export function parseDoc(raw: unknown): Doc {
  let o: any = raw;
  if (typeof raw === 'string') { try { o = JSON.parse(raw); } catch { o = {}; } }
  const items: Item[] = Array.isArray(o?.items) ? o.items.slice(0, MAX_ITEMS).flatMap((i: any, n: number): Item[] => {
    const kind: Kind | null = ['text', 'rect', 'circle', 'sticker'].includes(i?.kind) ? i.kind : null;
    if (!kind) return [];
    return [{ id: typeof i.id === 'string' ? i.id.slice(0, 24) : `i${n}`, kind, x: clamp(i.x, 0, W, 50), y: clamp(i.y, 0, H, 50), w: clamp(i.w, 10, W, 80), h: clamp(i.h, 10, H, 80), fill: color(i.fill, '#3b82f6'), text: typeof i.text === 'string' ? i.text.slice(0, 80) : '', size: clamp(i.size, 8, 120, 32) }];
  }) : [];
  return { bg: color(o?.bg, '#ffffff'), items };
}

let counter = 0;
export const newId = () => `i${Date.now().toString(36)}${(counter++).toString(36)}`;

export function makeItem(kind: Kind, extra: Partial<Item> = {}): Item {
  const base = { id: newId(), kind, x: W / 2, y: H / 2, w: 100, h: 100, fill: '#3b82f6', text: '', size: 36 };
  const k = kind === 'text' ? { text: 'Hello!', fill: '#111827', size: 40 } : kind === 'sticker' ? { text: '⭐', size: 64 } : {};
  return { ...base, ...k, ...extra };
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/** Items are drawn centred on (x, y). */
export function toSvg(doc: Doc): string {
  const parts = doc.items.map((i) => {
    if (i.kind === 'rect') return `<rect x="${i.x - i.w / 2}" y="${i.y - i.h / 2}" width="${i.w}" height="${i.h}" rx="12" fill="${i.fill}"/>`;
    if (i.kind === 'circle') return `<ellipse cx="${i.x}" cy="${i.y}" rx="${i.w / 2}" ry="${i.h / 2}" fill="${i.fill}"/>`;
    return `<text x="${i.x}" y="${i.y}" font-size="${i.size}" text-anchor="middle" dominant-baseline="central" font-family="Nunito, Arial, sans-serif" font-weight="800" fill="${i.fill}">${esc(i.text)}</text>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="${doc.bg}"/>${parts.join('')}</svg>`;
}

export const move = (doc: Doc, id: string, dx: number, dy: number): Doc => ({ ...doc, items: doc.items.map((i) => (i.id === id ? { ...i, x: clamp(i.x + dx, 0, W, i.x), y: clamp(i.y + dy, 0, H, i.y) } : i)) });
export const update = (doc: Doc, id: string, patch: Partial<Item>): Doc => parseDoc({ ...doc, items: doc.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) });
export const remove = (doc: Doc, id: string): Doc => ({ ...doc, items: doc.items.filter((i) => i.id !== id) });
/** Bring forward (+1) or send back (-1). */
export function layer(doc: Doc, id: string, dir: 1 | -1): Doc {
  const a = [...doc.items]; const i = a.findIndex((x) => x.id === id); const j = i + dir;
  if (i < 0 || j < 0 || j >= a.length) return doc;
  [a[i], a[j]] = [a[j], a[i]]; return { ...doc, items: a };
}

export const TEMPLATES: { key: string; name: string; emoji: string; blurb: string; doc: Doc }[] = [
  { key: 'blank', name: 'Blank page', emoji: '📄', blurb: 'Start from nothing.', doc: { bg: '#ffffff', items: [] } },
  { key: 'poster', name: 'School poster', emoji: '🏫', blurb: 'Change the words and colours.', doc: { bg: '#dbeafe', items: [makeItem('circle', { id: 'a', x: 180, y: 190, w: 220, h: 220, fill: '#facc15' }), makeItem('sticker', { id: 'b', x: 180, y: 190, text: '🚀', size: 110 }), makeItem('text', { id: 'c', x: 180, y: 70, text: 'SCIENCE FAIR', size: 38, fill: '#1e3a8a' }), makeItem('text', { id: 'd', x: 180, y: 380, text: 'Friday at 10am', size: 28, fill: '#111827' })] } },
  { key: 'logo', name: 'Club logo', emoji: '🛡️', blurb: 'Design a badge for your club.', doc: { bg: '#ffffff', items: [makeItem('circle', { id: 'a', x: 180, y: 230, w: 240, h: 240, fill: '#22c55e' }), makeItem('circle', { id: 'b', x: 180, y: 230, w: 190, h: 190, fill: '#ffffff' }), makeItem('sticker', { id: 'c', x: 180, y: 230, text: '🦁', size: 110 }), makeItem('text', { id: 'd', x: 180, y: 400, text: 'LION CODERS', size: 32, fill: '#166534' })] } },
  { key: 'card', name: 'Birthday card', emoji: '🎂', blurb: 'Make a card for someone you love.', doc: { bg: '#fce7f3', items: [makeItem('text', { id: 'a', x: 180, y: 100, text: 'Happy Birthday!', size: 40, fill: '#be185d' }), makeItem('sticker', { id: 'b', x: 180, y: 240, text: '🎉', size: 120 }), makeItem('text', { id: 'c', x: 180, y: 390, text: 'From: me', size: 28, fill: '#111827' })] } },
];
