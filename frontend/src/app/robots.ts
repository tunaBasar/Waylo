import type { MetadataRoute } from 'next';
import { connection } from 'next/server';
import { indexingEnabled, robotsRules, siteUrl } from '@/lib/seo';

/** D131: closed unless WAYLO_PUBLIC_INDEXING=true (read at request time, so one image serves test and production). */
export default async function robots(): Promise<MetadataRoute.Robots> {
  await connection();
  return robotsRules(indexingEnabled(), siteUrl());
}
