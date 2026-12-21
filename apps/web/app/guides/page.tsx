import type { Metadata } from 'next';
import Link from 'next/link';
import { GUIDES } from '../../lib/guides';

export const metadata: Metadata = {
  title: 'Free tech guides for beginners and kids · desloop Academy',
  description: 'Plain-language guides to HTML, CSS, JavaScript and AI for children, parents and adults. Free to read.',
  alternates: { canonical: '/guides' },
};

export default function Page() {
  return (
    <main className="card" style={{ maxWidth: 760, margin: '24px auto' }}>
      <h1>Free tech guides</h1>
      <p>Short, clear guides for beginners of every age. When you are ready to practise, the first desloop course is free.</p>
      <ul>{GUIDES.map((g) => <li key={g.slug}><Link href={`/guides/${g.slug}`}>{g.title}</Link><br /><small>{g.level}</small></li>)}</ul>
      <p><Link className="btn-link" href="/signup">Start learning free</Link></p>
    </main>
  );
}
