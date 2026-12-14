'use client';

import dynamic from 'next/dynamic';

/** Map placeholder while maplibre-gl loads (same surface as the map box, no layout shift). */
function MapLoading() {
  return <div className="h-full w-full animate-pulse bg-surface-container motion-reduce:animate-none" aria-hidden="true" />;
}

/**
 * The only entry to the map code: maplibre-gl and its CSS load on the client, only where a map renders
 * (HOTEL-MAP-CONTRACT 2).
 */
export const HotelLocationMap = dynamic(() => import('./HotelLocationMap'), { ssr: false, loading: MapLoading });
export const ResultsMap = dynamic(() => import('./ResultsMap'), { ssr: false, loading: MapLoading });
export type { WebMapHotel } from './ResultsMap';
