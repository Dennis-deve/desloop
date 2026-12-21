'use client';
import { RequireRole } from '../auth-gate';
import { SchoolsGate } from '../schools-gate';
import { TeacherHome } from '../teacher-home';
export default function Page() { return <RequireRole roles={['teacher']}>{(out) => <SchoolsGate onSignOut={out}><TeacherHome onSignOut={out} /></SchoolsGate>}</RequireRole>; }
