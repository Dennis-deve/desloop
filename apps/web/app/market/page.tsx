'use client';
import { useRouter } from 'next/navigation';
import { RequireRole } from '../auth-gate';
import { Marketplace } from '../community';
import { homePath } from '../../lib/nav';
import { loadTokens } from '../../lib/session';
export default function Page() {
  const router = useRouter();
  return <RequireRole>{() => <main><Marketplace onExit={() => router.push(homePath(loadTokens()?.role))} /></main>}</RequireRole>;
}
