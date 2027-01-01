import type { MetadataRoute } from 'next';
import { connection } from 'next/server';
import { indexingEnabled, siteUrl } from '@/lib/seo';
import { sitemapEntries } from '@/lib/sitemap';
import { sitemapData } from '@/lib/seo-server';

/**
 * D131: home, the public lists, cities, hotels and tours on sale, legal and business pages. Empty unless
 * WAYLO_PUBLIC_INDEXING=true. The data is cached for hours (seo-server sitemapData).
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();
  if (!indexingEnabled()) return [];
  return sitemapEntries(siteUrl(), await sitemapData());
}
