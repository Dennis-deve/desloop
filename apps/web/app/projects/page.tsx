'use client';
import { RequireRole } from '../auth-gate';
import { MyProjects } from '../projects-panel';
import { Header } from '../shell';
export default function Page() { return <RequireRole roles={['student']}>{(out) => <main><Header title="Projects" onSignOut={out} /><MyProjects /></main>}</RequireRole>; }
