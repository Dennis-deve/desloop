'use client';
import type { ReactNode } from 'react';
import { useModules } from '../lib/modules';
import { Header } from './shell';
import { loadTokens } from '../lib/session';

/** Teachers and school admins live entirely inside the Schools branch. If an admin switches it off, say so plainly. */
export function SchoolsGate({ children, onSignOut }: { children: ReactNode; onSignOut: () => void }) {
  const mods = useModules();
  if (mods.has('schools')) return <>{children}</>;
  return (
    <>
      <Header title="desloop Schools" name={loadTokens()?.displayName} onSignOut={onSignOut} />
      <p className="msg info" role="status">{mods.known
        ? 'The schools area is not available for this account right now.'
        : 'Connect to check whether the schools area is available for this account.'}</p>
    </>
  );
}
