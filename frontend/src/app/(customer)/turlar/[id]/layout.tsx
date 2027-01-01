import type { Metadata } from 'next';
import { Suspense } from 'react';
import { JsonLd } from '@/components/seo/JsonLd';
import { publicApiUrl, siteUrl, tourJsonLd, tourPreview } from '@/lib/seo';
import { previewMetadata, publicTour } from '@/lib/seo-server';

/** D131: the link preview of a tour (title, agency, days, departure city, cover); plain "Tur" when the read fails. */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const tour = await publicTour((await params).id);
  return previewMetadata((t, api) => (tour ? tourPreview(tour, api, t) : null), 'Tur');
}

async function TourData({ params }: { params: Promise<{ id: string }> }) {
  const tour = await publicTour((await params).id);
  return tour ? <JsonLd data={tourJsonLd(tour, siteUrl(), publicApiUrl())} /> : null;
}

export default function Layout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  return (
    <>
      <Suspense fallback={null}><TourData params={params} /></Suspense>
      {children}
    </>
  );
}
