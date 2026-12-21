'use client';
import { RequireRole } from '../auth-gate';
import { PageFrame } from '../ui-bits';
import { Investors } from '../circles';

export default function Page() {
  return <RequireRole>{() => <PageFrame title="🤝 Investor introductions"><Investors /></PageFrame>}</RequireRole>;
}
