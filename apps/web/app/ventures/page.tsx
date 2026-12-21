'use client';
import { useRouter } from 'next/navigation';
import { RequireRole } from '../auth-gate';
import { Ventures } from '../community';
import { homePath } from '../../lib/nav';
import { loadTokens } from '../../lib/session';
export default function Page() {
  const router = useRouter();
  return <RequireRole>{() => <main><Ventures onExit={() => router.push(homePath(loadTokens()?.role))} /></main>}</RequireRole>;
}
