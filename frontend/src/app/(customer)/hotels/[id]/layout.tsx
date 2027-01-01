import type { Metadata } from 'next';
import { Suspense } from 'react';
import { JsonLd } from '@/components/seo/JsonLd';
import { hotelJsonLd, hotelPreview, publicApiUrl, siteUrl } from '@/lib/seo';
import { previewMetadata, publicHotel } from '@/lib/seo-server';

// Opt-out: AuthProvider in root layout reads usePathname(), which is a URL data hook
// that needs Suspense during prerender for dynamic routes. See docs: cacheComponents instant guide.
export const instant = false;

/** D131: the link preview of a hotel (name, city, stars, first approved photo); plain "Otel" when the read fails. */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const hotel = await publicHotel((await params).id);
  return previewMetadata((t, api) => (hotel ? hotelPreview(hotel, api, t) : null), 'Otel');
}

async function HotelData({ params }: { params: Promise<{ id: string }> }) {
  const hotel = await publicHotel((await params).id);
  return hotel ? <JsonLd data={hotelJsonLd(hotel, siteUrl(), publicApiUrl())} /> : null;
}

export default function Layout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  return (
    <>
      <Suspense fallback={null}><HotelData params={params} /></Suspense>
      {children}
    </>
  );
}
