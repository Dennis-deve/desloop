export type Os = 'ios' | 'android' | 'windows' | 'mac' | 'linux' | 'other';

export function detectOs(ua: string, platform = '', touchPoints = 0): Os {
  if (/iphone|ipad|ipod/i.test(ua) || (platform === 'MacIntel' && touchPoints > 1)) return 'ios'; // iPadOS pretends to be a Mac
  if (/android/i.test(ua)) return 'android';
  if (/windows/i.test(ua)) return 'windows';
  if (/mac os x|macintosh/i.test(ua)) return 'mac';
  if (/linux|cros/i.test(ua)) return 'linux';
  return 'other';
}

/** Optional installer files you host yourself (for example on R2). Each is used only if set. */
export type Installers = Partial<Record<Os, string>>;
export const INSTALLERS: Installers = {
  android: process.env.NEXT_PUBLIC_DOWNLOAD_ANDROID_URL,
  windows: process.env.NEXT_PUBLIC_DOWNLOAD_WINDOWS_URL,
  mac: process.env.NEXT_PUBLIC_DOWNLOAD_MAC_URL,
  linux: process.env.NEXT_PUBLIC_DOWNLOAD_LINUX_URL,
};

export type Action =
  | { kind: 'file'; url: string; label: string }     // a real installer file: one click downloads it
  | { kind: 'prompt'; label: string }                // the browser's own install prompt (installs the app and its offline data)
  | { kind: 'ios-steps'; label: string }             // iPhone and iPad cannot be installed by a button; show the two taps
  | { kind: 'none' };

const NAMES: Record<Os, string> = { ios: 'iPhone', android: 'Android', windows: 'Windows', mac: 'Mac', linux: 'Linux', other: 'your device' };

/** What the arrow does on this device. An https installer wins; otherwise the browser's install prompt; iOS gets the steps. */
export function chooseAction(os: Os, canPrompt: boolean, installers: Installers = INSTALLERS): Action {
  const url = installers[os];
  if (url && /^https:\/\//.test(url)) return { kind: 'file', url, label: `Download for ${NAMES[os]}` };
  if (os === 'ios') return { kind: 'ios-steps', label: 'Add to Home Screen' };
  if (canPrompt) return { kind: 'prompt', label: `Install on ${NAMES[os]}` };
  return { kind: 'none' };
}
