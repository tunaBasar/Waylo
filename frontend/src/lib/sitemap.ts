/** D131: the sitemap entries, pure (node tests). Hotels and tours only when they are on sale (the public lists). */
export const SITEMAP_STATIC = ['/', '/hotels', '/flights', '/bus', '/vehicles', '/turlar', '/paketler', '/kurumsal', '/yardim', '/isletme',
  '/yasal', '/yasal/gizlilik', '/yasal/kullanim-kosullari', '/yasal/on-bilgilendirme', '/yasal/mesafeli-satis', '/yasal/iptal-iade',
  '/yasal/cerezler', '/yasal/hakkimizda', '/yasal/iletisim', '/yasal/paket-tur'];
/** Search engines read at most 50 000 addresses per file; the list stays far below that with one file. */
export const SITEMAP_MAX = 50_000;

export interface SitemapEntry { url: string; lastModified?: string; changeFrequency?: 'daily' | 'weekly' | 'monthly'; priority?: number }

export function sitemapEntries(base: string, data: { hotels: { id: string; updatedAt?: string | null }[]; tours: { id: string }[]; cities: string[] }): SitemapEntry[] {
  const out: SitemapEntry[] = SITEMAP_STATIC.map((p) => ({ url: `${base}${p}`, changeFrequency: p.startsWith('/yasal') ? 'monthly' : 'daily', priority: p === '/' ? 1 : 0.6 }));
  for (const c of data.cities) out.push({ url: `${base}/hotels?city=${encodeURIComponent(c)}`, changeFrequency: 'daily', priority: 0.7 });
  for (const h of data.hotels) out.push({ url: `${base}/hotels/${encodeURIComponent(h.id)}`, changeFrequency: 'weekly', priority: 0.8, ...(h.updatedAt ? { lastModified: h.updatedAt } : {}) });
  for (const t of data.tours) out.push({ url: `${base}/turlar/${encodeURIComponent(t.id)}`, changeFrequency: 'daily', priority: 0.8 });
  return out.slice(0, SITEMAP_MAX);
}
