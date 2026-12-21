import type { MetadataRoute } from 'next';
import { SITE_URL, PUBLIC_PAGES } from '../lib/site-meta';

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return PUBLIC_PAGES.map((p) => ({ url: `${SITE_URL}${p.path}`, lastModified: now, changeFrequency: p.freq, priority: p.priority }));
}
