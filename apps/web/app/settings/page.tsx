'use client';
import { RequireRole } from '../auth-gate';
import { PageFrame } from '../ui-bits';
import { SettingsPanel } from '../settings-panel';

export default function Page() {
  return <RequireRole>{() => <PageFrame title="Settings"><SettingsPanel /></PageFrame>}</RequireRole>;
}
