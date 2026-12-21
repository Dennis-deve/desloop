'use client';
import { RequireRole } from '../auth-gate';
import { PageFrame } from '../ui-bits';
import { Agents } from '../circles';

export default function Page() {
  return <RequireRole>{() => <PageFrame title="🤖 AI agents"><Agents /></PageFrame>}</RequireRole>;
}
