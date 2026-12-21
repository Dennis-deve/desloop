import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'desloop Academy',
    short_name: 'desloop',
    description: 'Learn real technology skills, online or offline. For ages 7 to adult.',
    start_url: '/',
    display: 'standalone',
    background_color: '#030820',
    theme_color: '#030820',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
