'use client';
import { useEffect, useState } from 'react';

const LOOK = 'desloop-look';
const THEME = 'desloop-theme';
export type Look = 'classic' | 'showcase';
export type Theme = 'auto' | 'light' | 'dark';

const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private window: not remembered */ } };

export const readLook = (): Look => (read(LOOK) === 'showcase' ? 'showcase' : 'classic');
export const readTheme = (): Theme => { const t = read(THEME); return t === 'light' || t === 'dark' ? t : 'auto'; };
export function applyLook(look: Look) { document.documentElement.dataset.look = look; write(LOOK, look); }
export function applyTheme(theme: Theme) { document.documentElement.dataset.theme = theme; write(THEME, theme); }

const NEXT: Record<Theme, Theme> = { auto: 'light', light: 'dark', dark: 'auto' };
const LABEL: Record<Theme, string> = { auto: '🌓 Auto', light: '☀️ Light', dark: '🌙 Dark' };

/** Two small switches: Light / Dark / Auto (the original white look is Light), and the Showcase look. Both are remembered on this device. */
export function LookToggle() {
  const [look, setLook] = useState<Look>('classic');
  const [theme, setTheme] = useState<Theme>('auto');
  useEffect(() => { setLook(readLook()); setTheme(readTheme()); }, []);
  return (
    <span className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
      <button type="button" className="ghost small" data-testid="theme-toggle" aria-label={`Colour theme: ${theme}. Press to change.`}
        onClick={() => { const n = NEXT[theme]; applyTheme(n); setTheme(n); }}>{LABEL[theme]}</button>
      <button type="button" className="ghost small" aria-pressed={look === 'showcase'} data-testid="look-toggle"
        onClick={() => { const n: Look = look === 'showcase' ? 'classic' : 'showcase'; applyLook(n); setLook(n); }}>
        {look === 'showcase' ? '🌌 Showcase: on' : '🌌 Showcase'}
      </button>
    </span>
  );
}
