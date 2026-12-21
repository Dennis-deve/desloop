import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { GUIDES, guideBySlug } from '../../../lib/guides';
import { SITE_URL } from '../../../lib/site-meta';

export const dynamicParams = false;
export function generateStaticParams() { return GUIDES.map((g) => ({ slug: g.slug })); }

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const g = guideBySlug((await params).slug);
  if (!g) return {};
  return { title: `${g.title} · desloop Academy`, description: g.description, alternates: { canonical: `/guides/${g.slug}` }, openGraph: { type: 'article', title: g.title, description: g.description, url: `${SITE_URL}/guides/${g.slug}` } };
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const g = guideBySlug((await params).slug);
  if (!g) notFound();
  const ld = { '@context': 'https://schema.org', '@type': 'Article', headline: g.title, description: g.description, author: { '@type': 'Organization', name: 'desloop Academy' }, publisher: { '@type': 'Organization', name: 'desloop Academy' }, mainEntityOfPage: `${SITE_URL}/guides/${g.slug}` };
  return (
    <main className="card" style={{ maxWidth: 760, margin: '24px auto' }}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld) }} />
      <p><Link href="/guides">← All guides</Link></p>
      <h1>{g.title}</h1>
      <p><small>{g.level}</small></p>
      {g.sections.map((s) => <section key={s.h}><h2>{s.h}</h2>{s.p.map((t) => <p key={t}>{t}</p>)}</section>)}
      {g.try && <section><h2>Try it</h2><pre>{g.try}</pre></section>}
      <p><Link className="btn-link" href="/signup" data-testid="guide-cta">Practise this free on desloop Academy</Link></p>
    </main>
  );
}
