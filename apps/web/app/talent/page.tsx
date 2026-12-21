'use client';
import { RequireRole } from '../auth-gate';
import { PageFrame } from '../ui-bits';
import { Talent } from '../circles';

export default function Page() {
  return <RequireRole>{() => <PageFrame title="💼 Talent and recruiters"><Talent /></PageFrame>}</RequireRole>;
}
