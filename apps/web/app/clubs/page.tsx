'use client';
import { RequireRole } from '../auth-gate';
import { PageFrame } from '../ui-bits';
import { Clubs } from '../circles';

export default function Page() {
  return <RequireRole>{() => <PageFrame title="👥 Clubs"><Clubs /></PageFrame>}</RequireRole>;
}
