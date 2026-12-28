/** Set NEXT_PUBLIC_SITE_URL to your real address (no trailing slash) before building. Used for links, the sitemap and sharing previews. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(/\/$/, '');
export const SITE_NAME = 'desloop Academy';
export const SITE_TITLE = 'desloop Academy: learn coding, AI and tech skills, online or offline';
export const SITE_DESCRIPTION = 'AI-guided tech lessons for ages 7 to adult: web, coding, AI, robotics and cyber safety. Works without internet. Safe for children, with tools for parents, teachers and schools. Start free.';
export const KEYWORDS = ['learn coding', 'coding for kids', 'tech education Africa', 'offline learning app', 'learn web development', 'AI tutor', 'robotics for kids', 'cyber safety for children', 'adult coding classes', 'desloop'];

export const PUBLIC_PAGES: { path: string; freq: 'daily' | 'weekly' | 'monthly' | 'yearly'; priority: number }[] = [
  { path: '/', freq: 'weekly', priority: 1 },
  { path: '/signup', freq: 'monthly', priority: 0.8 },
  { path: '/guides', freq: 'weekly', priority: 0.7 },
  { path: '/how-it-works', freq: 'monthly', priority: 0.8 },
  { path: '/who-its-for', freq: 'monthly', priority: 0.8 },
  { path: '/curriculum', freq: 'weekly', priority: 0.8 },
  { path: '/labs', freq: 'monthly', priority: 0.8 },
  { path: '/offline-learning', freq: 'monthly', priority: 0.6 },
  { path: '/guides/what-is-html', freq: 'monthly', priority: 0.7 },
  { path: '/guides/what-is-css', freq: 'monthly', priority: 0.7 },
  { path: '/guides/what-is-javascript', freq: 'monthly', priority: 0.7 },
  { path: '/guides/what-is-ai', freq: 'monthly', priority: 0.7 },
  { path: '/waitlist', freq: 'weekly', priority: 0.8 },
  { path: '/join-team', freq: 'monthly', priority: 0.5 },
  { path: '/invest', freq: 'monthly', priority: 0.5 },
  { path: '/events', freq: 'weekly', priority: 0.6 },
  { path: '/safety', freq: 'monthly', priority: 0.6 },
  { path: '/community-rules', freq: 'yearly', priority: 0.3 },
  { path: '/referral-terms', freq: 'yearly', priority: 0.3 },
  { path: '/privacy', freq: 'yearly', priority: 0.3 },
  { path: '/terms', freq: 'yearly', priority: 0.3 },
];

/** Paths that are the public front of the site: they are drawn on the server so search engines read them. */
export const isPublicPath = (p: string) => PUBLIC_PAGES.some((x) => x.path === p) || p === '/signin';

/** Signed-in screens: never listed. */
export const PRIVATE_PREFIXES = ['/learn', '/parent', '/teacher', '/school', '/admin', '/staff', '/settings', '/notifications', '/certificates', '/billing', '/plan', '/tools', '/projects', '/exams', '/showcase', '/olympiads', '/signin/sso', '/verify', '/offline', '/healthz', '/refer', '/market', '/agents', '/clubs', '/investors', '/talent', '/ventures'];
export const isPrivatePath = (p: string) => PRIVATE_PREFIXES.some((x) => p === x || p.startsWith(x + '/'));

export function jsonLd() {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'EducationalOrganization', '@id': `${SITE_URL}/#org`, name: SITE_NAME, url: SITE_URL, logo: `${SITE_URL}/icon-512.png`, parentOrganization: { '@type': 'Organization', name: 'Destech Solutions' }, description: SITE_DESCRIPTION },
      { '@type': 'WebSite', '@id': `${SITE_URL}/#site`, url: SITE_URL, name: SITE_NAME, publisher: { '@id': `${SITE_URL}/#org` }, inLanguage: ['en', 'fr'] },
      { '@type': 'Course', name: 'Web basics: HTML, CSS and JavaScript', description: 'The first desloop course. Free to start, with an AI mentor that explains how each skill is used in real life.', provider: { '@id': `${SITE_URL}/#org` }, isAccessibleForFree: true, educationalLevel: 'Beginner' },
    ],
  };
}
