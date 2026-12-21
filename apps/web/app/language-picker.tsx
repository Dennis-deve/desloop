'use client';
import { useEffect, useState } from 'react';
import { LANGS, isLang, type Lang } from '../lib/i18n';
import { readLang, setLang, useT } from './use-t';

export function LanguagePicker() {
  const t = useT();
  const [lang, setL] = useState<Lang>('en');
  useEffect(() => setL(readLang()), []);
  return (
    <label className="row" style={{ gap: 6 }}>
      <span className="sr-only">{t('lang.label')}</span>
      <select data-testid="lang-picker" aria-label={t('lang.label')} value={lang} onChange={(e) => { if (isLang(e.target.value)) { setL(e.target.value); setLang(e.target.value); } }}
        style={{ width: 'auto', padding: '4px 8px' }}>
        {LANGS.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
      </select>
    </label>
  );
}
