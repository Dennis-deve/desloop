import { accessTokenSubject } from './account-subject.ts';
import { isBand, type Band } from './age.ts';

type AgeStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
type Profile = { id?: string; role?: string; ageBand?: unknown };
const prefix = 'desloop.ageBand.v2.';

/** The old shared age cache is intentionally ignored because its owner is unknown. */
export function cachedAccountAge(token: string, storage: AgeStorage | null): Band | null {
  const subject = accessTokenSubject(token);
  if (!subject || !storage) return null;
  try {
    const value = storage.getItem(prefix + subject);
    return isBand(value) ? value : null;
  } catch { return null; }
}

/** Update only the profile belonging to the still-current account, even if a request finishes late. */
export async function refreshAccountAge(
  token: string,
  currentToken: () => string,
  fetchProfile: () => Promise<Profile>,
  isCurrent: () => boolean,
  storage: AgeStorage | null,
  publish: (age: Band | null) => void,
): Promise<void> {
  const subject = accessTokenSubject(token);
  if (!subject) return;
  try {
    const profile = await fetchProfile();
    if (!isCurrent() || accessTokenSubject(currentToken()) !== subject ||
        typeof profile.id !== 'string' || profile.id.toLowerCase() !== subject) return;
    const age = profile.role === 'student' && isBand(profile.ageBand) ? profile.ageBand : null;
    try {
      if (age) storage?.setItem(prefix + subject, age);
      else storage?.removeItem(prefix + subject);
    } catch { /* Network result is still usable in this view. */ }
    publish(age);
  } catch { /* Offline: retain this account's own cached band, or use the youngest fallback. */ }
}
