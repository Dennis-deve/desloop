'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { loadTokens } from '../lib/session';
import { LookToggle } from './look-toggle';
import { LanguagePicker } from './language-picker';
import { useT } from './use-t';
import { useModules } from '../lib/modules';

/** Small links in every header: settings, certificates, alerts for parents, and the Staff area for people who hold a role. */
export function AccountLinks() {
  const t = useT();
  const mods = useModules();
  const [staff, setStaff] = useState(false);
  const [unread, setUnread] = useState(0);
  const role = loadTokens()?.role;
  useEffect(() => {
    if (!role) return;
    api('GET', '/staff/me').then((s) => setStaff(s.roles.length > 0)).catch(() => undefined);
    if (role === 'parent' || role === 'student') api('GET', '/notifications').then((n) => setUnread(n.unread)).catch(() => undefined);
  }, [role]);
  if (!role) return <span className="row" style={{ gap: 8, flexWrap: 'wrap' }}><LanguagePicker /><LookToggle /></span>;
  return (
    <nav className="row" style={{ gap: 8, flexWrap: 'wrap' }} aria-label="Account">
      {(role === 'parent' || role === 'student') && <Link className="btn-link ghost small" href="/notifications" data-testid="nav-alerts">🔔 {t('nav.alerts')}{unread > 0 ? ` (${unread})` : ''}</Link>}
      {role === 'student' && <Link className="btn-link ghost small" href="/certificates" data-testid="nav-certs">🏅 {t('nav.certs')}</Link>}
      {(role === 'student' || role === 'parent') && <Link className="btn-link ghost small" href="/exams" data-testid="nav-exams">📝 Exams</Link>}
      {role === 'student' && mods.has('integrations') && <Link className="btn-link ghost small" href="/projects" data-testid="nav-projects">🏆 Projects</Link>}
      {role !== 'parent' && mods.has('integrations') && <Link className="btn-link ghost small" href="/tools" data-testid="nav-tools">🧰 Tools</Link>}
      {mods.has('olympiads') && role !== 'platform_admin' && <Link className="btn-link ghost small" href="/olympiads" data-testid="nav-olympiads">🏆 Olympiads</Link>}
      {staff && <Link className="btn-link ghost small" href="/staff" data-testid="nav-staff">🛡️ {t('nav.staff')}</Link>}
      <LanguagePicker />
      <LookToggle />
      <Link className="btn-link ghost small" href="/settings" data-testid="nav-settings">⚙️ {t('nav.settings')}</Link>
    </nav>
  );
}
