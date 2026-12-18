import type { MetadataRoute } from 'next';
import { discoveryPages, indexPublicPages, siteOrigin } from '@/lib/site-metadata';

export default function robots(): MetadataRoute.Robots {
  if (!indexPublicPages()) return { rules: { userAgent: '*', disallow: '/' } };
  // General search crawlers need to fetch noindex pages to observe the exclusion.
  return {
    rules: [
      { userAgent: ['*', 'Googlebot', 'Bingbot'], allow: '/', disallow: '/api/' },
      { userAgent: ['OAI-SearchBot', 'Claude-SearchBot', 'PerplexityBot'],
        allow: [...discoveryPages.map(page => page.path + '$'), '/llms.txt$', '/sitemap.xml$', '/_next/static/', '/fonts/'],
        disallow: '/' },
      { userAgent: ['GPTBot', 'ClaudeBot', 'Google-Extended'], disallow: '/' },
    ],
    sitemap: new URL('/sitemap.xml', siteOrigin()).href,
  };
}
