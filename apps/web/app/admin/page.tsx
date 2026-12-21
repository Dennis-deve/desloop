'use client';
import { RequireRole } from '../auth-gate';
import { StudioHome } from '../studio-home';
export default function Page() { return <RequireRole roles={['platform_admin']}>{(out) => <StudioHome onSignOut={out} />}</RequireRole>; }
