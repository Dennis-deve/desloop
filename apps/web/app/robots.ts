import type { MetadataRoute } from 'next';
import { SITE_URL } from '../lib/site-meta';

const AI_BOTS = ['GPTBot', 'ChatGPT-User', 'OAI-SearchBot', 'ClaudeBot', 'Claude-User', 'Claude-SearchBot', 'anthropic-ai', 'PerplexityBot', 'Perplexity-User', 'CCBot', 'Bytespider', 'Amazonbot', 'Google-Extended', 'Applebot-Extended', 'cohere-ai', 'Diffbot', 'FacebookBot', 'meta-externalagent', 'MistralAI-User', 'YouBot'];

/** Search engines may read the public pages. Signed-in screens are blocked here and also carry a noindex header. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      // AI crawlers and agents are not welcome: the app is for learners, and children's pages must not feed AI training or automated tools.
      { userAgent: AI_BOTS, disallow: '/' },{ userAgent: '*', allow: '/', disallow: ['/learn', '/parent', '/teacher', '/school', '/admin', '/staff', '/settings', '/notifications', '/certificates', '/billing', '/plan', '/tools', '/projects', '/exams', '/showcase', '/olympiads', '/signin/sso', '/verify', '/offline', '/healthz'] }],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
