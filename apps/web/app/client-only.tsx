'use client';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { isPublicPath } from '../lib/site-meta';

/**
 * Renders nothing on the server for signed-in screens. The page's HTML ships as an empty shell and the app draws itself in the browser,
 * so "view source" and simple scrapers see no content. (A browser still has to receive the app's code to run it,
 * so this raises the effort for a copier; it does not make the code secret. The real protection is the server.)
 */
export function ClientOnly({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  // The public front pages are drawn on the server so Google can read them. The signed-in app stays an empty shell until it loads.
  return ready || isPublicPath(path) ? <>{children}</> : null;
}
