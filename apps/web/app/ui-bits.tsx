'use client';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ApiError } from '../lib/api';

export const errText = (e: unknown) => (e as ApiError).message ?? 'Something went wrong.';
export const Msg = ({ error, ok }: { error?: string; ok?: string }) => (error ? <p role="alert" className="msg error">{error}</p> : ok ? <p role="status" className="msg ok">{ok}</p> : null);
export const PageFrame = ({ title, children }: { title: string; children: ReactNode }) => (
  <main>
    <p><Link href="/">← Back</Link></p>
    <h1>{title}</h1>
    {children}
  </main>
);
export const when = (iso: string) => new Date(iso).toLocaleString();
