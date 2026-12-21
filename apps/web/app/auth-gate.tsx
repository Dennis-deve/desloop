'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { loadTokens, logout, type Role } from '../lib/session';
import { homePath } from '../lib/nav';

/** Sends people who are signed out to /signin, and people with the wrong kind of account to their own home. */
export function RequireRole({ roles, children }: { roles?: Role[]; children: (signOut: () => void) => ReactNode }) {
  const router = useRouter();
  const [role, setRole] = useState<Role | null | undefined>(undefined);
  useEffect(() => { setRole(loadTokens()?.role ?? null); }, []);
  useEffect(() => {
    if (role === undefined) return;
    if (role === null) router.replace('/signin');
    else if (roles && !roles.includes(role)) router.replace(homePath(role));
  }, [role, roles, router]);
  const signOut = () => { logout(); router.replace('/'); };
  if (!role || (roles && !roles.includes(role))) return null;
  return <>{children(signOut)}</>;
}
