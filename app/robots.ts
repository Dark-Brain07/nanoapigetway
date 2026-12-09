import { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://nanoapigetway.vercel.app';
  return {
    rules: {
      userAgent: '*',
      allow: ['/', '/dashboard', '/marketplace', '/provider', '/pricing', '/docs', '/status', '/llms.txt', '/llms-full.txt'],
    },
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
