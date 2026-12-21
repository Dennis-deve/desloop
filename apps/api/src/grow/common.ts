import { ForbiddenException } from '@nestjs/common';
import { Queryable } from '../db/database.service';

export interface Person { id: string; role: string; band: '7-12' | '13-17' | 'adult'; name: string; email: string | null }

/** Who is this, and which age band are they in. Staff, parents and adult learners are adults; students use their stored band. */
export async function person(db: Queryable, id: string): Promise<Person> {
  const { rows } = await db.query<{ id: string; role: string; age_band: string | null; display_name: string; email: string | null }>(
    'select id, role, age_band, display_name, email from users where id = $1',
    [id],
  );
  const u = rows[0];
  if (!u) throw new ForbiddenException();
  const band = u.role === 'student' ? ((u.age_band as Person['band']) ?? '7-12') : 'adult';
  return { id: u.id, role: u.role, band, name: u.display_name, email: u.email };
}

export const isAdult = (p: Person) => p.band === 'adult';

/** Only the first name is ever shown to other people. */
export const firstName = (name: string) => name.trim().split(/\s+/)[0] || 'Friend';

/** A picked avatar, never an uploaded photo: the same emoji for the same person every time. */
const AVATARS = ['🦊', '🐢', '🦉', '🐙', '🦋', '🐬', '🦁', '🐝', '🐧', '🦜'];
export const avatar = (id: string) => AVATARS[parseInt(id.replace(/-/g, '').slice(0, 6), 16) % AVATARS.length];

const DISTRESS = [
  /kill (my|me)self/i, /suicid/i, /want to die/i, /end my life/i, /hurt (my|me)self/i, /self[- ]?harm/i, /cut (my|me)self/i, /don'?t want to (live|be here)/i, /better off without me/i,
];
export const looksDistressed = (t: string) => DISTRESS.some((r) => r.test(t));

/** Contact details never go on a public board: email, phone numbers, links, handles. */
export function contactDetail(t: string): string | null {
  if (/[^\s@]+@[^\s@]+\.[^\s@]+/.test(t)) return 'an email address';
  if (/(https?:\/\/|www\.)\S+/i.test(t) || /\b[a-z0-9-]+\.(com|org|net|io|gh|me|co|app|tv)\b/i.test(t)) return 'a web link';
  if (/(\d[\s().-]*){7,}/.test(t)) return 'a phone number';
  if (/(^|\s)@\w{2,}/.test(t)) return 'a username';
  if (/\b(whatsapp|snapchat|instagram|telegram|tiktok|discord)\b/i.test(t)) return 'another app or account';
  return null;
}

export const CARING =
  'It sounds like things might be really hard right now. Please talk to a grown-up you trust today: a parent, a teacher or a relative. If you are in danger right now, call your local emergency number. Your message was not posted.';
