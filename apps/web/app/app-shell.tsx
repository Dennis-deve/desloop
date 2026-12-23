'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { api } from '../lib/api';
import { homePath } from '../lib/nav';
import { loadTokens, logout, type Role } from '../lib/session';
import { AccountLinks } from './account-links';

const I = (d: ReactNode) => <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
const ICON = {
  home: I(<><path d="M3 11l9-8 9 8" /><path d="M5 10v10h5v-6h4v6h5V10" /></>),
  build: I(<><path d="M12 2l2.5 6.5L21 11l-6.5 2.5L12 20l-2.5-6.5L3 11l6.5-2.5z" /></>),
  bell: I(<><path d="M6 8a6 6 0 0112 0c0 7 3 8 3 8H3s3-1 3-8" /><path d="M10 20a2 2 0 004 0" /></>),
  exam: I(<><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M9 8h6M9 12h6M9 16h3" /></>),
  shield: I(<><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" /></>),
  more: I(<><circle cx="5" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="19" cy="12" r="1.6" /></>),
};
type Tab = { href: string; label: string; icon: keyof typeof ICON; test: string; badge?: boolean; emoji?: string; color?: string };

/** Seven to twelve year olds get four big picture tabs with one short word each. */
function kidTabs(): Tab[] {
  return [
    { href: '/learn', label: 'Home', icon: 'home', test: 'tab-home', emoji: '🏠', color: '#6366f1' },
    { href: '/projects', label: 'Make', icon: 'build', test: 'tab-projects', emoji: '🎨', color: '#ec4899' },
    { href: '/certificates', label: 'Badges', icon: 'exam', test: 'tab-badges', emoji: '🏅', color: '#f59e0b' },
    { href: '/notifications', label: 'News', icon: 'bell', test: 'tab-alerts', badge: true, emoji: '🔔', color: '#06b6d4' },
  ];
}
function tabsFor(role: Role, kid: boolean): Tab[] {
  if (kid) return kidTabs();
  const home: Tab = { href: homePath(role), label: 'Home', icon: 'home', test: 'tab-home' };
  if (role === 'student') return [home, { href: '/projects', label: 'Projects', icon: 'build', test: 'tab-projects' }, { href: '/exams', label: 'Exams', icon: 'exam', test: 'tab-exams' }, { href: '/notifications', label: 'Alerts', icon: 'bell', test: 'tab-alerts', badge: true }];
  if (role === 'parent') return [home, { href: '/projects', label: 'Projects', icon: 'build', test: 'tab-projects' }, { href: '/exams', label: 'Exams', icon: 'exam', test: 'tab-exams' }, { href: '/notifications', label: 'Alerts', icon: 'bell', test: 'tab-alerts', badge: true }];
  return [home];
}
const HIDE = new Set(['/', '/signin', '/signup']);

/** Makes signed-in screens feel like a phone app: a tab bar at the bottom and a "More" sheet for everything else. */
export function AppShell() {
  const path = usePathname() ?? '/';
  const router = useRouter();
  const [role, setRole] = useState<Role | null>(null);
  const [unread, setUnread] = useState(0);
  const [more, setMore] = useState(false);
  const [kid, setKid] = useState(false);
  useEffect(() => {
    const r = loadTokens()?.role ?? null; setRole(r); setMore(false);
    let band = ''; try { band = localStorage.getItem('desloop.ageBand') ?? ''; } catch { /* ignore */ }
    setKid(r === 'student' && band === '7-12');
  }, [path]);
  const on = !!role && !HIDE.has(path);
  useEffect(() => { document.body.classList.toggle('app-on', on); document.body.classList.toggle('kid', on && kid); return () => { document.body.classList.remove('app-on'); document.body.classList.remove('kid'); }; }, [on, kid]);
  useEffect(() => { if (on && (role === 'parent' || role === 'student')) api<{ unread: number }>('GET', '/notifications').then((n) => setUnread(n.unread)).catch(() => undefined); }, [on, role, path]);
  useEffect(() => { if (!more) return; const k = (e: KeyboardEvent) => e.key === 'Escape' && setMore(false); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [more]);
  if (!on || !role) return null;
  const active = (h: string) => path === h || (h !== '/' && path.startsWith(h + '/'));
  return (
    <>
      <nav className="tabbar" aria-label="Main">
        {tabsFor(role, kid).map((t) => (
          <Link key={t.href} href={t.href} className={`tab${active(t.href) ? ' on' : ''}`} data-testid={t.test} aria-current={active(t.href) ? 'page' : undefined}>
            <span className="ico" style={t.color ? ({ ['--tab' as any]: t.color } as any) : undefined}>{t.emoji ?? ICON[t.icon]}{t.badge && unread > 0 && <b className="dot">{unread > 9 ? '9+' : unread}</b>}</span><span>{t.label}</span>
          </Link>
        ))}
        <button className={`tab${more ? ' on' : ''}`} onClick={() => setMore(!more)} aria-expanded={more} data-testid="tab-more"><span className="ico" style={kid ? ({ ['--tab' as any]: '#a855f7' } as any) : undefined}>{kid ? '⋯' : ICON.more}</span><span>{kid ? 'Menu' : 'More'}</span></button>
      </nav>
      {more && (
        <div className="sheet-wrap" onClick={() => setMore(false)} data-testid="more-sheet">
          <div className="sheet" role="dialog" aria-label="More" onClick={(e) => e.stopPropagation()}>
            <div className="grab" aria-hidden="true" />
            <AccountLinks />
            <button className="ghost" style={{ marginTop: 12, width: '100%' }} onClick={() => { logout(); setMore(false); router.replace('/'); }} data-testid="sheet-signout">Sign out</button>
          </div>
        </div>
      )}
    </>
  );
}
