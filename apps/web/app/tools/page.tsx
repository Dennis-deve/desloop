'use client';
import { RequireRole } from '../auth-gate';
import { ToolsPanel } from '../tools-panel';
import { Header } from '../shell';
export default function Page() { return <RequireRole roles={['student', 'teacher', 'school_admin', 'platform_admin']}>{(out) => <main><Header title="Tools" onSignOut={out} /><ToolsPanel /></main>}</RequireRole>; }
