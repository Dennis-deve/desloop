'use client';
import { RequireRole } from '../auth-gate';
import { Exams } from '../exams-panel';
import { Header } from '../shell';
import { loadTokens } from '../../lib/session';
export default function Page() { return <RequireRole roles={['student', 'parent']}>{(out) => <main><Header title="Certification exams" onSignOut={out} /><Exams role={loadTokens()?.role === 'parent' ? 'parent' : 'student'} /></main>}</RequireRole>; }
