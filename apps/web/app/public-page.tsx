import Link from 'next/link';
import type { ReactNode } from 'react';
import { Logo } from './logo';

export function PublicPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main style={{ maxWidth: 760, margin: '24px auto', padding: '0 16px' }}>
      <Link href="/" aria-label="desloop home"><Logo height={36} /></Link>
      <h1>{title}</h1>
      <article className="prose" style={{ lineHeight: 1.6 }}>{children}</article>
      <p><Link href="/">← Back to desloop</Link></p>
    </main>
  );
}
