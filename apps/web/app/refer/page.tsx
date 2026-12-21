'use client';
import { RequireRole } from '../auth-gate';
import { ReferPanel } from '../refer-panel';
export default function Page() { return <RequireRole>{() => <ReferPanel />}</RequireRole>; }
