import { MetadataRoute } from 'next';
import { APP_PUBLIC_URL } from '@/lib/arcConfig';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: ['/', '/dashboard', '/marketplace', '/provider', '/pricing', '/docs', '/status', '/llms.txt', '/llms-full.txt'],
    },
    sitemap: `${APP_PUBLIC_URL}/sitemap.xml`,
  };
}
