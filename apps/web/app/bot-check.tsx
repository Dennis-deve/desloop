'use client';
import { useEffect, useRef } from 'react';
import { TURNSTILE_SITE_KEY, setBotToken } from '../lib/session';

declare global { interface Window { turnstile?: { render: (el: HTMLElement, o: Record<string, unknown>) => string; reset: (id?: string) => void; remove: (id?: string) => void } } }

/** The "I am human" box (Cloudflare Turnstile). Shows nothing if no site key is set. Call resetBotCheck() after each try, because a token works once. */
export function BotCheck() {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!TURNSTILE_SITE_KEY || !box.current) return;
    let id: string | undefined; let cancelled = false;
    const mount = () => {
      if (cancelled || !window.turnstile || !box.current) return;
      id = window.turnstile.render(box.current, { sitekey: TURNSTILE_SITE_KEY, callback: (t: string) => setBotToken(t), 'expired-callback': () => setBotToken(''), 'error-callback': () => setBotToken('') });
      (window as any).__botCheckId = id;
    };
    if (window.turnstile) mount();
    else {
      const s = document.createElement('script');
      s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; s.async = true; s.onload = mount; document.head.appendChild(s);
    }
    return () => { cancelled = true; setBotToken(''); try { if (id) window.turnstile?.remove(id); } catch { /* ignore */ } };
  }, []);
  if (!TURNSTILE_SITE_KEY) return null;
  return <div ref={box} data-testid="bot-check" style={{ margin: '12px 0' }} />;
}

export function resetBotCheck() { setBotToken(''); try { window.turnstile?.reset((window as any).__botCheckId); } catch { /* ignore */ } }
