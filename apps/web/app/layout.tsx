import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { AppShell } from './app-shell';
import { InstallArrow } from './install-arrow';
import { AnnouncementBanner } from './announcement-banner';
import { TextMotion } from './text-motion';
import { ClientOnly } from './client-only';
import { RegisterServiceWorker } from './register-sw';
import { KEYWORDS, SITE_DESCRIPTION, SITE_NAME, SITE_TITLE, SITE_URL } from '../lib/site-meta';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: SITE_TITLE, template: '%s' },
  description: SITE_DESCRIPTION,
  keywords: KEYWORDS,
  applicationName: SITE_NAME,
  authors: [{ name: 'Destech Solutions' }],
  alternates: { canonical: '/' },
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1 } },
  openGraph: { type: 'website', siteName: SITE_NAME, title: SITE_TITLE, description: SITE_DESCRIPTION, url: SITE_URL, images: [{ url: '/og.png', width: 1200, height: 630, alt: 'desloop Academy' }], locale: 'en' },
  twitter: { card: 'summary_large_image', title: SITE_TITLE, description: SITE_DESCRIPTION, images: ['/og.png'] },
  icons: { icon: '/favicon.png', apple: '/apple-touch-icon.png' },
  ...(process.env.GOOGLE_SITE_VERIFICATION ? { verification: { google: process.env.GOOGLE_SITE_VERIFICATION } } : {}),
};
export const viewport: Viewport = { themeColor: '#030820', width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: "try{var d=document.documentElement,l=localStorage.getItem('desloop-look'),t=localStorage.getItem('desloop-theme');if(l==='showcase')d.dataset.look='showcase';if(t==='light'||t==='dark')d.dataset.theme=t}catch(e){}" }} /></head>
      <body>
        <RegisterServiceWorker />
        <noscript>desloop needs JavaScript to run.</noscript>
        <ClientOnly><AnnouncementBanner /><main className="page">{children}</main><AppShell /><InstallArrow /><TextMotion /></ClientOnly>
      </body>
    </html>
  );
}
