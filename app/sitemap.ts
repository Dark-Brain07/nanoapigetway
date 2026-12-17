import { MetadataRoute } from 'next';
import { APP_PUBLIC_URL } from '@/lib/arcConfig';

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = APP_PUBLIC_URL;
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
