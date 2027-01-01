import type { Metadata } from 'next';
import { pageMetadata } from '@/lib/seo-server';
import HotelsPage from './HotelsPage';

/**
 * D131: /hotels with a city has its own title and canonical address (the city only: dates, party and filters are the
 * same page for search engines). The page itself stays the client component in HotelsPage.tsx.
 */
export async function generateMetadata({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }): Promise<Metadata> {
  const raw = (await searchParams).city;
  const city = (Array.isArray(raw) ? raw[0] : raw ?? '').trim().slice(0, 80);
  return city
    ? pageMetadata(`/hotels?city=${encodeURIComponent(city)}`, '{city} otelleri', '{city} otellerinde müsaitlik ve fiyatlar, tek sepette ödeme.', { city })
    : pageMetadata('/hotels', 'Oteller', 'Türkiye genelinde otellerde müsaitlik ve fiyatlar, tek sepette ödeme.');
}

export default function Page() {
  return <HotelsPage />;
}
