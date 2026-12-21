'use client';
import { RequireRole } from '../auth-gate';
import { PageFrame } from '../ui-bits';
import { Certificates } from '../inbox-panel';

export default function Page() {
  return <RequireRole>{() => <PageFrame title="🏅 Your certificates"><Certificates /></PageFrame>}</RequireRole>;
}
