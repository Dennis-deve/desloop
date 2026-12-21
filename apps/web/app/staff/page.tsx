'use client';
import { RequireRole } from '../auth-gate';
import { PageFrame } from '../ui-bits';
import { StaffConsole } from '../staff-console';

export default function Page() {
  return <RequireRole>{() => <PageFrame title="Staff area"><StaffConsole /></PageFrame>}</RequireRole>;
}
