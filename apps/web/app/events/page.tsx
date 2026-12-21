import type { Metadata } from 'next';
import Link from 'next/link';
import { Logo } from '../logo';
import { EventPage } from '../events-panel';

export default function Page() {
  return (
    <main>
      <p><Link href="/" aria-label="desloop home"><Logo height={36} /></Link></p>
      <EventPage />
    </main>
  );
}

export const metadata: Metadata = { title: 'Events · desloop Academy', description: 'Live masterclasses and community events from desloop Academy. See dates, packages and how to register.', alternates: { canonical: '/events' } };
