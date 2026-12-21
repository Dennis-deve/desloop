'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { loadTokens } from '../lib/session';
import { homePath } from '../lib/nav';
import { Landing, LandingFooter } from './landing';
import { jsonLd } from '../lib/site-meta';

/** The front page. Someone who is already signed in goes straight to their own home. */
export default function Page() {
  const router = useRouter();
  useEffect(() => {
    const role = loadTokens()?.role;
    if (role) router.replace(homePath(role));
  }, [router]);
  // Drawn on the server too, so search engines read the real page. A signed-in visitor is sent on to their home.
  return (<><script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd()) }} /><Landing /><LandingFooter /></>);
}
