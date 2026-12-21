'use client';
import { RequireRole } from '../auth-gate';
import { AdminHome } from '../admin-home';
import { SchoolsGate } from '../schools-gate';
export default function Page() { return <RequireRole roles={['school_admin']}>{(out) => <SchoolsGate onSignOut={out}><AdminHome onSignOut={out} /></SchoolsGate>}</RequireRole>; }
