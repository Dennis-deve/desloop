import type { NextConfig } from 'next';

const api = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';
const dev = process.env.NODE_ENV !== 'production';

/**
 * Content-Security-Policy. The app is its own origin plus its API. Nothing else may load scripts, frames or form posts,
 * and nobody may frame the app (clickjacking). 'unsafe-inline' stays for scripts because Next.js and the learner's own
 * preview frames need it; the preview frames are sandboxed, so they cannot reach the app's storage or cookies.
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com 'wasm-unsafe-eval'${dev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  `connect-src 'self' ${api}${dev ? ' ws: wss:' : ''}`,
  "media-src 'self' blob: https:",
  "frame-src 'self' https://challenges.cloudflare.com about: blob: data: https://www.youtube-nocookie.com https://player.vimeo.com",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(dev ? [] : ['upgrade-insecure-requests']),
].join('; ');

const security = [
  { key: 'Content-Security-Policy', value: csp },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), geolocation=(), payment=(), usb=(), microphone=(self)' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Cross-Origin-Resource-Policy', value: 'same-site' },
];

import { PRIVATE_PREFIXES as PRIVATE } from './lib/site-meta';

const config: NextConfig = {
  transpilePackages: ['@desloop/sync-client'],
  poweredByHeader: false,
  productionBrowserSourceMaps: false, // never ship readable source maps
  async headers() {
    return [
      { source: '/:path*', headers: security },
      // Public pages may be listed by search engines. Everything behind sign-in is not (also blocked in robots.txt).
      ...PRIVATE.flatMap((p) => [p, `${p}/:path*`]).map((source) => ({ source, headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] })),
      // The service worker must always be re-checked so updates reach learners.
      { source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache' }] },
    ];
  },
};

export default config;
