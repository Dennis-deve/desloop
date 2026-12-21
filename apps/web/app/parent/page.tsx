'use client';
import { RequireRole } from '../auth-gate';
import { ParentHome } from '../parent-home';
export default function Page() { return <RequireRole roles={['parent']}>{(out) => <ParentHome onSignOut={out} />}</RequireRole>; }
