/** Interface languages. English is complete. Anything missing in another language shows in English, never as a blank or a key. */
export const LANGS = [
  { code: 'en', label: 'English' },
  { code: 'fr', label: 'Français' },
  { code: 'tw', label: 'Twi (beta)' },
] as const;
export type Lang = (typeof LANGS)[number]['code'];

const en = {
  'nav.settings': 'Settings', 'nav.alerts': 'Alerts', 'nav.certs': 'Certificates', 'nav.staff': 'Staff',
  'signin.title': 'Sign in', 'signin.id': 'Username, email or phone', 'signin.pw': 'Password', 'signin.go': 'Sign in', 'signin.busy': 'Signing in…',
  'signin.or': 'or continue with', 'signin.adult': 'I am 18 or older (needed to create an account this way)',
  'landing.start': 'Start building', 'landing.how': 'See how it works',
  'lang.label': 'Language',
  'tools.title': 'Tools and integrations', 'olympiads.title': 'Olympiads',
  'reminders.title': 'Reminders', 'reminders.save': 'Saved', 'install.add': 'Add to Home Screen',
} as const;
type Key = keyof typeof en;

const fr: Partial<Record<Key, string>> = {
  'nav.settings': 'Paramètres', 'nav.alerts': 'Alertes', 'nav.certs': 'Certificats', 'nav.staff': 'Équipe',
  'signin.title': 'Se connecter', 'signin.id': "Nom d'utilisateur ou e-mail", 'signin.pw': 'Mot de passe', 'signin.go': 'Se connecter', 'signin.busy': 'Connexion…',
  'signin.or': 'ou continuer avec', 'signin.adult': "J'ai 18 ans ou plus (nécessaire pour créer un compte ainsi)",
  'landing.start': 'Commencer à créer', 'landing.how': 'Voir comment ça marche',
  'lang.label': 'Langue',
  'tools.title': 'Outils et intégrations', 'olympiads.title': 'Olympiades',
  'reminders.title': 'Rappels', 'reminders.save': 'Enregistré', 'install.add': "Ajouter à l'écran d'accueil",
};

/** Beta: a first draft that a native speaker must review before it is promoted. Kept short on purpose. */
const tw: Partial<Record<Key, string>> = {
  'nav.settings': 'Nhyehyɛe', 'signin.title': 'Kɔ mu', 'signin.pw': 'Pasuwɔd', 'signin.id': 'Username anaa email',
  'landing.start': 'Hyɛ ase', 'lang.label': 'Kasa',
};

const DICT: Record<Lang, Partial<Record<Key, string>>> = { en, fr, tw };

export const isLang = (x: unknown): x is Lang => LANGS.some((l) => l.code === x);
export function translate(lang: Lang, key: Key): string { return DICT[lang][key] ?? en[key]; }
/** Picks the best language from the browser's list, or English. */
export function pickLang(preferred: readonly string[]): Lang {
  for (const p of preferred) { const c = p.slice(0, 2).toLowerCase(); if (isLang(c)) return c; if (c === 'ak') return 'tw'; }
  return 'en';
}
export type { Key };
