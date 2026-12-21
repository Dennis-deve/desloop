'use client';
import { useEffect, useState } from 'react';
import { isLang, pickLang, translate, type Key, type Lang } from '../lib/i18n';

const KEY = 'desloop-lang';
const EVT = 'desloop-lang-change';
export function readLang(): Lang {
  try { const v = localStorage.getItem(KEY); if (isLang(v)) return v; } catch { /* not remembered */ }
  return pickLang(typeof navigator === 'undefined' ? [] : navigator.languages ?? []);
}
export function setLang(l: Lang) {
  try { localStorage.setItem(KEY, l); } catch { /* private window */ }
  document.documentElement.lang = l === 'tw' ? 'ak' : l;
  window.dispatchEvent(new Event(EVT));
}
/** `const t = useT(); t('signin.title')`: changes the moment the person picks another language. */
export function useT(): (k: Key) => string {
  const [lang, setL] = useState<Lang>('en');
  useEffect(() => { setL(readLang()); const f = () => setL(readLang()); window.addEventListener(EVT, f); return () => window.removeEventListener(EVT, f); }, []);
  return (k) => translate(lang, k);
}
