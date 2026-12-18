import type { MetadataRoute } from 'next';
import { discoveryPages, siteOrigin, indexPublicPages } from '@/lib/site-metadata';

export default function sitemap(): MetadataRoute.Sitemap {
  return indexPublicPages() ? discoveryPages.map(page => ({ url: new URL(page.path, siteOrigin()).href })) : [];
}
