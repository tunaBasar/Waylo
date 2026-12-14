'use client';

import { useEffect, useRef } from 'react';
import { Map as MapLibre, Marker } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { MAP_STYLE, STREET_ZOOM, type LatLon } from '@/lib/hotel-map';
import { useMapScheme } from './useMapScheme';

/** Teal pin of the hotel page preview (a dot with a surface ring); token classes so it follows the theme. */
export function pinElement(): HTMLElement {
  const el = document.createElement('div');
  el.setAttribute('aria-hidden', 'true');
  el.className = 'flex h-11 w-11 items-center justify-center';
  const dot = document.createElement('span');
  dot.className = 'block h-5 w-5 rounded-full bg-primary shadow-card ring-4 ring-surface-container-lowest';
  el.appendChild(dot);
  return el;
}

/**
 * Still OpenFreeMap preview at street level (HOTEL-MAP-CONTRACT 3): `interactive: false`, attribution visible.
 * Loaded only on the client through next/dynamic (components/map/index.tsx).
 */
export default function HotelLocationMap({ point }: { point: LatLon }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibre | null>(null);
  const scheme = useMapScheme();
  const first = useRef(scheme);

  useEffect(() => {
    if (!box.current) return;
    const m = new MapLibre({
      container: box.current, style: MAP_STYLE[first.current], center: [point.longitude, point.latitude], zoom: STREET_ZOOM,
      interactive: false, attributionControl: { compact: true },
    });
    new Marker({ element: pinElement(), anchor: 'bottom' }).setLngLat([point.longitude, point.latitude]).addTo(m);
    map.current = m;
    return () => { m.remove(); map.current = null; };
  }, [point.latitude, point.longitude]);

  useEffect(() => {
    if (map.current && first.current !== scheme) { first.current = scheme; map.current.setStyle(MAP_STYLE[scheme]); }
  }, [scheme]);

  return <div ref={box} className="h-full w-full" data-testid="hotel-location-map" />;
}
