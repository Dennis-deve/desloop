/** Turns what a person types into +country-number form. A leading 0 means Ghana (+233), because that is where most of our families are. */
export function normalizePhone(input: string, defaultCountry = '233'): string | null {
  let s = input.trim().replace(/[\s\-().]/g, '');
  if (!s) return null;
  if (s.startsWith('00')) s = '+' + s.slice(2);
  else if (s.startsWith('+')) { /* already international */ }
  else if (s.startsWith('0')) s = '+' + defaultCountry + s.slice(1);
  else if (/^\d+$/.test(s) && s.length >= 11) s = '+' + s; // 233201234567
  else return null;
  return /^\+[1-9]\d{7,14}$/.test(s) ? s : null;
}

/** A phone number typed as a sign-in name: only digits, +, spaces and dashes. */
export const looksLikePhone = (s: string) => /^\+?[\d\s\-().]{7,20}$/.test(s.trim()) && /\d{7}/.test(s.replace(/\D/g, ''));

export const USERNAME = /^(?=.*[a-z])[a-z0-9][a-z0-9._-]{2,29}$/;
export const RESERVED_USERNAMES = new Set(['admin', 'administrator', 'support', 'help', 'desloop', 'root', 'staff', 'moderator', 'security', 'info', 'team', 'null', 'undefined']);
