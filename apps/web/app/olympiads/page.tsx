'use client';
import { RequireRole } from '../auth-gate';
import { OlympiadsPanel } from '../olympiads-panel';
import { Header } from '../shell';
export default function Page() { return <RequireRole roles={['student', 'parent', 'teacher', 'school_admin']}>{(out) => <main><Header title="Olympiads" onSignOut={out} /><OlympiadsPanel /></main>}</RequireRole>; }
