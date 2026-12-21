'use client';
import { RequireRole } from '../auth-gate';
import { PageFrame } from '../ui-bits';
import { Notifications } from '../inbox-panel';

export default function Page() {
  return <RequireRole>{() => <PageFrame title="🔔 Alerts"><Notifications /></PageFrame>}</RequireRole>;
}
