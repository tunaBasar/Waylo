/**
 * Decision D131, what the outside world sees of Waylo: link previews, robots, sitemap and structured data. Pure helpers,
 * import-free so node tests can load them. Everything is off until WAYLO_PUBLIC_INDEXING=true: test and staging never land
 * in a search engine.
 */

export const SITE_NAME = 'Waylo';

/** Indexing is allowed only when the setting says exactly "true". */
export function indexingEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return (env.WAYLO_PUBLIC_INDEXING ?? '').trim().toLowerCase() === 'true';
}

/** The public address of the site (no trailing slash), for absolute links in previews, sitemap and canonical tags. */
export function siteUrl(env: Record<string, string | undefined> = process.env): string {
  const v = (env.WAYLO_PUBLIC_URL || env.WAYLO_APP_BASE_URL || 'http://localhost:3000').trim();
  return v.replace(/\/+$/, '');
}

/** The gateway as the browser and link preview robots reach it (photos in previews). */
export function publicApiUrl(env: Record<string, string | undefined> = process.env): string {
  return (env.NEXT_PUBLIC_API_URL || 'http://localhost:8080').replace(/\/+$/, '');
}

/** The gateway as the web server reaches it (inside docker by its service name). */
export function internalApiUrl(env: Record<string, string | undefined> = process.env): string {
  return (env.API_INTERNAL_URL || env.NEXT_PUBLIC_API_URL || 'http://localhost:8080').replace(/\/+$/, '');
}

/** Paths a search engine may read; everything personal, a checkout step or an API stays out. */
export const PRIVATE_PATHS = ['/partner', '/admin', '/isletme/basvuru', '/orders', '/cart', '/profile', '/quotes', '/settings',
  '/favourites', '/friends', '/price-alerts', '/split-invitations', '/support', '/rentals', '/odeme', '/plan', '/kurumsal/talepler',
  '/login', '/register', '/verify', '/verify-email-sent', '/hesap-kapatildi', '/forgot-password', '/reset-password', '/api'];

export interface RobotsRules { rules: { userAgent: string; allow?: string | string[]; disallow: string | string[] }[]; sitemap?: string }

/** robots.txt: closed without the setting; with it only the public pages, no tokens and no searches with dates. */
export function robotsRules(enabled: boolean, base: string): RobotsRules {
  if (!enabled) return { rules: [{ userAgent: '*', disallow: '/' }] };
  return {
    rules: [{
      userAgent: '*', allow: '/',
      // query strings carry dates, party sizes and tokens: the canonical page without them is what is indexed
      disallow: [...PRIVATE_PATHS, '/*?*token=', '/*?*checkIn=', '/*?*dateFrom=', '/*?*date=', '/*?*next='],
    }],
    sitemap: `${base}/sitemap.xml`,
  };
}

/**
 * The JSON of a JSON-LD script, safe inside <script type="application/ld+json">: a name written by a business cannot
 * close the tag ("</script>") or open a comment, and line separators cannot break the script.
 */
export function jsonLdText(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

const clip = (s: string | null | undefined, max: number): string => {
  const v = (s ?? '').replace(/\s+/g, ' ').trim();
  return v.length > max ? `${v.slice(0, max - 1).trimEnd()}…` : v;
};

type T = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const fill: T = (text, values) => text.replace(/\{(\w+)\}/g, (m, k: string) => (values && k in values ? String(values[k]) : m));

export interface SeoHotel {
  id: string; name: string; city: string; country?: string | null; address?: string | null; starRating?: number | null;
  description?: string | null; latitude?: number | null; longitude?: number | null; averageScore?: number | null;
  reviewCount?: number | null; coverMediaId?: string | null;
}

export interface PreviewMeta { title: string; description: string; image: string | null; path: string }

/** Hotel preview: name, city and stars (no price: it changes). */
export function hotelPreview(h: SeoHotel, api: string, t: T = fill): PreviewMeta {
  const stars = h.starRating && h.starRating > 0 ? t('{count} yıldızlı otel', { count: h.starRating }) : t('Otel');
  return {
    title: `${h.name}, ${h.city}`,
    description: clip([stars, h.city, h.description].filter(Boolean).join(' · '), 200),
    image: h.coverMediaId ? `${api}/api/hotels/${encodeURIComponent(h.id)}/media/${encodeURIComponent(h.coverMediaId)}` : null,
    path: `/hotels/${encodeURIComponent(h.id)}`,
  };
}

/** schema.org Hotel: only values the hotel has; a rating only with real reviews (the site's scale is 5). */
export function hotelJsonLd(h: SeoHotel, base: string, api: string): Record<string, unknown> {
  const out: Record<string, unknown> = {
    '@context': 'https://schema.org', '@type': 'Hotel', name: h.name, url: `${base}/hotels/${encodeURIComponent(h.id)}`,
    address: { '@type': 'PostalAddress', addressLocality: h.city, ...(h.address ? { streetAddress: h.address } : {}), ...(h.country ? { addressCountry: h.country } : {}) },
  };
  if (h.description) out.description = clip(h.description, 500);
  if (h.coverMediaId) out.image = `${api}/api/hotels/${encodeURIComponent(h.id)}/media/${encodeURIComponent(h.coverMediaId)}`;
  if (h.starRating && h.starRating > 0) out.starRating = { '@type': 'Rating', ratingValue: h.starRating };
  if (h.latitude != null && h.longitude != null) out.geo = { '@type': 'GeoCoordinates', latitude: h.latitude, longitude: h.longitude };
  if (h.averageScore != null && Number.isFinite(h.averageScore) && h.reviewCount && h.reviewCount > 0) {
    out.aggregateRating = { '@type': 'AggregateRating', ratingValue: Math.round(h.averageScore * 10) / 10, reviewCount: h.reviewCount, bestRating: 5, worstRating: 1 };
  }
  return out;
}

export interface SeoTour {
  id: string; title: string; summary?: string | null; departureCity: string; places?: string[] | null; days: number; nights: number;
  agencyName: string; currency?: string | null; photoUrls?: string[] | null; priceAdult?: number | null;
  departures?: { date: string; priceAdult?: number | null; free?: number | null }[] | null;
}

/** Tour preview: title, agency, days and departure city. */
export function tourPreview(tour: SeoTour, api: string, t: T = fill): PreviewMeta {
  const line = t('{city} kalkışlı, {count} gün', { city: tour.departureCity, count: tour.days });
  return {
    title: tour.title,
    description: clip([line, tour.agencyName, tour.summary].filter(Boolean).join(' · '), 200),
    image: tour.photoUrls && tour.photoUrls[0] ? `${api}${tour.photoUrls[0]}` : null,
    path: `/turlar/${encodeURIComponent(tour.id)}`,
  };
}

/** schema.org TouristTrip with one Offer per departure on sale (price from the departure or the tour). */
export function tourJsonLd(tour: SeoTour, base: string, api: string): Record<string, unknown> {
  const url = `${base}/turlar/${encodeURIComponent(tour.id)}`;
  const offers = (tour.departures ?? []).map((d) => {
    const price = d.priceAdult ?? tour.priceAdult;
    return price == null ? null : {
      '@type': 'Offer', price, priceCurrency: tour.currency || 'TRY', url, validThrough: d.date,
      availability: d.free != null && d.free <= 0 ? 'https://schema.org/SoldOut' : 'https://schema.org/InStock',
    };
  }).filter(Boolean);
  const out: Record<string, unknown> = {
    '@context': 'https://schema.org', '@type': 'TouristTrip', name: tour.title, url,
    provider: { '@type': 'TravelAgency', name: tour.agencyName },
  };
  if (tour.summary) out.description = clip(tour.summary, 500);
  if (tour.photoUrls && tour.photoUrls[0]) out.image = `${api}${tour.photoUrls[0]}`;
  if (tour.places && tour.places.length) out.itinerary = { '@type': 'ItemList', itemListElement: tour.places.map((p, i) => ({ '@type': 'ListItem', position: i + 1, item: { '@type': 'Place', name: p } })) };
  if (offers.length) out.offers = offers;
  return out;
}

/** Open Graph and Twitter card fields of a preview (absolute URLs). */
export function previewFields(p: PreviewMeta, base: string, locale: string): Record<string, unknown> {
  const url = `${base}${p.path}`;
  const images = p.image ? [{ url: p.image }] : undefined;
  return {
    // absolute: the "%s | Waylo" template of the root layout is not applied to a generated title of a nested layout
    title: { absolute: `${p.title} | ${SITE_NAME}` },
    description: p.description,
    alternates: { canonical: url },
    openGraph: { type: 'website', siteName: SITE_NAME, title: p.title, description: p.description, url, locale, ...(images ? { images } : {}) },
    twitter: { card: p.image ? 'summary_large_image' : 'summary', title: p.title, description: p.description, ...(p.image ? { images: [p.image] } : {}) },
  };
}
