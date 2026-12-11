import { MetadataRoute } from 'next';

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://nanoapigetway.vercel.app';
  const now = new Date();
  const routes = [
    '/',
    '/dashboard',
    '/marketplace',
    '/provider',
    '/chat',
    '/add-funds',
    '/pricing',
    '/docs',
    '/docs/api',
    '/docs/who-pays',
    '/status',
    '/privacy',
    '/terms',
  ];

  return routes.map((route) => ({
    url: `${baseUrl}${route}`,
    lastModified: now,
    changeFrequency: route === '/' || route === '/marketplace' ? 'daily' : 'weekly',
    priority: route === '/' ? 1.0 : 0.8,
  }));
}
