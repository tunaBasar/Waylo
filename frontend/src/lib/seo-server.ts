import { cacheLife } from 'next/cache';
import { cookies } from 'next/headers';
import type { Metadata } from 'next';
import { internalApiUrl, previewFields, publicApiUrl, siteUrl, SITE_NAME, type PreviewMeta, type SeoHotel, type SeoTour } from '@/lib/seo';
import { translate, type Dictionary, type Lang } from '@/lib/i18n';

/**
 * D131 server side: one short request to the gateway with a timeout, cached, never an error. A preview that cannot be
 * built gives the plain page title instead of an error page.
 */
const TIMEOUT_MS = 1500;

async function getJson<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(`${internalApiUrl()}${path}`, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    const body = await res.json() as { data?: T };
    return body?.data ?? null;
  } catch {
    return null;
  }
}

/** Public reads for previews: cached for minutes, so a shared link does not hit the backend each time. */
export async function publicHotel(id: string): Promise<SeoHotel | null> {
  'use cache';
  cacheLife('minutes');
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const h = await getJson<SeoHotel>(`/api/hotels/${encodeURIComponent(id)}`);
  if (!h) cacheLife('seconds'); // a failed read is tried again soon, not kept for minutes
  return h;
}

export async function publicTour(id: string): Promise<SeoTour | null> {
  'use cache';
  cacheLife('minutes');
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const tour = await getJson<SeoTour>(`/api/tours/${encodeURIComponent(id)}`);
  if (!tour) cacheLife('seconds');
  return tour;
}

/** Sitemap reads: hotels and tours on sale, cached for hours. */
export async function sitemapData(): Promise<{ hotels: { id: string; updatedAt?: string | null }[]; tours: { id: string }[]; cities: string[] }> {
  'use cache';
  cacheLife('hours');
  const [hotels, tours, cities] = await Promise.all([
    getJson<{ id: string; updatedAt?: string | null }[]>('/api/hotels?size=1000&page=0'),
    getJson<{ items: { id: string }[] }>('/api/tours?size=50&page=0'),
    getJson<{ city: string }[]>('/api/hotels/cities?q=&limit=50'),
  ]);
  if (!hotels || !tours || !cities) cacheLife('minutes'); // backend down: the short sitemap is not kept for hours
  return { hotels: hotels ?? [], tours: tours?.items ?? [], cities: (cities ?? []).map((c) => c.city) };
}

/** The reader's language from the cookie; link preview robots send none and get Turkish. */
export async function previewLang(): Promise<{ lang: Lang; dict: Dictionary | null; locale: string }> {
  try {
    const lang: Lang = (await cookies()).get('waylo_lang')?.value === 'en' ? 'en' : 'tr';
    const dict = lang === 'en' ? (await import('@/locales/en.json')).default as Dictionary : null;
    return { lang, dict, locale: lang === 'en' ? 'en_GB' : 'tr_TR' };
  } catch {
    return { lang: 'tr', dict: null, locale: 'tr_TR' };
  }
}

/** Metadata of a preview in the reader's language; `fallback` is the plain title when the data is missing. */
export async function previewMetadata(build: (t: (s: string, v?: Readonly<Record<string, string | number>>) => string, api: string) => PreviewMeta | null,
  fallback: string): Promise<Metadata> {
  const { lang, dict, locale } = await previewLang();
  const t = (s: string, v?: Readonly<Record<string, string | number>>) => translate(dict, lang, s, v);
  const p = build(t, publicApiUrl());
  if (!p) return { title: { absolute: `${t(fallback)} | ${SITE_NAME}` } };
  return previewFields(p, siteUrl(), locale) as Metadata;
}

/** A fixed page (home, /turlar, /paketler ...): title, description, canonical and the card without a picture. */
export async function pageMetadata(path: string, title: string, description: string,
  values?: Readonly<Record<string, string | number>>): Promise<Metadata> {
  const { lang, dict, locale } = await previewLang();
  const t = (s: string) => translate(dict, lang, s, values);
  const url = `${siteUrl()}${path}`;
  return {
    title: t(title), description: t(description), alternates: { canonical: url },
    openGraph: { type: 'website', siteName: SITE_NAME, title: t(title), description: t(description), url, locale },
    twitter: { card: 'summary', title: t(title), description: t(description) },
  };
}
