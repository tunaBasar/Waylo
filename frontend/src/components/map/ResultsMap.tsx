'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { LngLatBounds, Map as MapLibre, Marker, Popup } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { FIT_PADDING, MAP_STYLE, STREET_ZOOM, fromPinText, nightlyLine, pinLabel, pinText, type LatLon, type Nightly } from '@/lib/hotel-map';
import { ratingChip } from '@/lib/hotel-detail';
import { creditText } from '@/lib/hotel-media';
import { RatingChipView } from '@/components/hotel/RatingChip';
import { useMapScheme } from './useMapScheme';
import { useT } from '@/lib/i18n-context';
import type { TFn } from '@/lib/i18n';

export interface WebMapHotel {
  id: string;
  name: string;
  town: string;
  href: string;
  coverUrl: string | null;
  coverCredit?: string | null;
  averageScore?: number | null;
  reviewCount?: number | null;
  /** Nightly price of a dated search; null gives a plain pin. */
  nightly: Nightly | null;
  /** rooms of the dated search; from two rooms on the price line says "2 oda, gecelik" */
  rooms?: number;
  /** From-price of an undated item; the pin reads "X TL'den". */
  fromPrice?: Nightly | null;
  point: LatLon;
}

export interface ResultsMapProps {
  hotels: WebMapHotel[];
  selectedId: string | null;
  /** Card hovered or focused in the desktop list. */
  highlightId?: string | null;
  onSelect: (id: string | null) => void;
  /** Desktop: small popup on the pin; phones: bottom card. */
  desktop: boolean;
  /** Phones: floating "Liste" button. */
  onList?: () => void;
}

const PIN_BASE = 'inline-flex items-center justify-center gap-1 rounded-full border-2 border-primary px-2.5 py-1 text-sm font-semibold shadow-card transition-colors duration-150 motion-reduce:transition-none';
const PIN_IDLE = 'bg-surface-container-lowest text-on-surface group-hover:bg-primary-container group-hover:text-on-primary-container';
const PIN_LIT = 'bg-primary-container text-on-primary-container scale-110';
const PIN_ON = 'bg-primary text-on-primary';

function pinClasses(on: boolean, lit: boolean): string {
  return `${PIN_BASE} ${on ? PIN_ON : lit ? PIN_LIT : PIN_IDLE}`;
}

/** Price pin as a real button (hit area 44 px), label "<otel adı>, gecelik ₺X". */
function pinButton(h: WebMapHotel, onClick: () => void, locale: string, t: TFn): { el: HTMLButtonElement; inner: HTMLSpanElement } {
  const el = document.createElement('button');
  el.type = 'button';
  el.setAttribute('aria-label', pinLabel(h.name, h.nightly, locale, t));
  el.dataset.testid = `map-pin-${h.id}`;
  el.className = 'group flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-full bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';
  const inner = document.createElement('span');
  inner.setAttribute('aria-hidden', 'true');
  const text = pinText(h.nightly, locale) ?? fromPinText(h.fromPrice, locale, t);
  if (text) {
    inner.textContent = text;
  } else {
    // Undated search: a plain pin without price (a teal dot inside the pill).
    const dot = document.createElement('span');
    dot.className = 'my-1 block h-2.5 w-2.5 rounded-full bg-current';
    inner.appendChild(dot);
  }
  el.appendChild(inner);
  el.addEventListener('click', (e) => { e.stopPropagation(); onClick(); });
  return { el, inner };
}

function HotelMapCard({ h, compact, onClose }: { h: WebMapHotel; compact: boolean; onClose: () => void }) {
  const { t, locale } = useT();
  const [failed, setFailed] = useState(false);
  const credit = h.coverUrl && !failed ? creditText(h.coverCredit, t) : null;
  const rating = ratingChip(h.averageScore, h.reviewCount, locale, t);
  return (
    <div className={`overflow-hidden rounded-photo bg-surface-container-lowest text-on-surface shadow-card ${compact ? 'w-64' : 'w-full'}`} data-testid="map-card">
      <div className={`relative w-full bg-surface-container ${compact ? 'aspect-[16/9]' : 'aspect-[21/9]'}`}>
        {h.coverUrl && !failed ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={h.coverUrl} alt={h.name} loading="lazy" onError={() => setFailed(true)} className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-surface-container-high">
            <span aria-hidden="true" className="material-symbols-outlined text-4xl text-outline">hotel</span>
          </div>
        )}
        {credit && <p className="absolute inset-x-0 bottom-0 truncate bg-photo-scrim px-3 py-1 text-[11px] text-on-photo">{credit}</p>}
        <button type="button" onClick={onClose} aria-label={t('Kapat')}
          className="absolute right-2 top-2 flex h-11 w-11 items-center justify-center rounded-full bg-surface-container-lowest text-on-surface shadow-card hover:bg-surface-container-high active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
          <span aria-hidden="true" className="material-symbols-outlined text-[20px]">close</span>
        </button>
      </div>
      <div className="space-y-1.5 p-3">
        <p className="line-clamp-2 text-base font-bold leading-snug">{h.name}</p>
        {!compact && <RatingChipView rating={rating} className="shadow-none ring-1 ring-outline-variant" />}
        {!compact && <p className="truncate text-sm text-on-surface-variant">{h.town}</p>}
        {h.nightly && <p className="num text-sm font-semibold">{nightlyLine(h.nightly, h.rooms, locale, t)}</p>}
        <Link href={h.href}
          className="mt-1 flex min-h-11 w-full items-center justify-center rounded-xl bg-primary px-4 text-sm font-semibold text-on-primary transition hover:bg-primary-hover active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none">
          {t('Oteli görün')}
        </Link>
      </div>
    </div>
  );
}

/**
 * Harita of /hotels (HOTEL-MAP-CONTRACT 4) on OpenFreeMap: price pins, fit to all pins (padding 48), selection with a
 * popup (desktop) or a bottom card (phones). Loaded only on the client through next/dynamic (components/map/index.tsx).
 */
export default function ResultsMap({ hotels, selectedId, highlightId = null, onSelect, desktop, onList }: ResultsMapProps) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibre | null>(null);
  const pins = useRef(new Map<string, { marker: Marker; inner: HTMLSpanElement }>());
  const popup = useRef<Popup | null>(null);
  const popupBox = useMemo(() => document.createElement('div'), []);
  const select = useRef(onSelect);
  const scheme = useMapScheme();
  const { t, locale } = useT();
  const shownScheme = useRef(scheme);
  const sel = hotels.find((h) => h.id === selectedId) ?? null;

  useEffect(() => { select.current = onSelect; }, [onSelect]);

  // The map itself, once.
  useEffect(() => {
    if (!box.current) return;
    const m = new MapLibre({ container: box.current, style: MAP_STYLE[shownScheme.current], center: [35, 39], zoom: 5, attributionControl: { compact: true } });
    m.on('click', () => select.current(null));
    map.current = m;
    const markers = pins.current;
    return () => { markers.forEach((p) => p.marker.remove()); markers.clear(); popup.current?.remove(); m.remove(); map.current = null; };
  }, []);

  useEffect(() => {
    if (map.current && shownScheme.current !== scheme) { shownScheme.current = scheme; map.current.setStyle(MAP_STYLE[scheme]); }
  }, [scheme]);

  // Pins follow the result set; a new set refits.
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    pins.current.forEach((p) => p.marker.remove());
    pins.current.clear();
    for (const h of hotels) {
      const { el, inner } = pinButton(h, () => select.current(h.id), locale, t);
      const marker = new Marker({ element: el }).setLngLat([h.point.longitude, h.point.latitude]).addTo(m);
      pins.current.set(h.id, { marker, inner });
    }
    if (hotels.length === 1) {
      m.jumpTo({ center: [hotels[0].point.longitude, hotels[0].point.latitude], zoom: STREET_ZOOM });
    } else if (hotels.length > 1) {
      const b = new LngLatBounds();
      hotels.forEach((h) => b.extend([h.point.longitude, h.point.latitude]));
      m.fitBounds(b, { padding: FIT_PADDING, duration: 0, maxZoom: STREET_ZOOM });
    }
  }, [hotels, locale, t]);

  // Pin looks: selected teal filled, highlighted from the list, idle surface with a teal border.
  useEffect(() => {
    pins.current.forEach((p, id) => {
      const on = id === selectedId;
      p.inner.className = pinClasses(on, id === highlightId);
      p.marker.getElement().style.zIndex = on || id === highlightId ? '2' : '1';
    });
  }, [selectedId, highlightId, hotels]);

  // Desktop popup on the selected pin.
  useEffect(() => {
    popup.current?.remove();
    popup.current = null;
    const m = map.current;
    if (!m || !desktop || !sel) return;
    const p = new Popup({ closeButton: false, closeOnClick: false, offset: 28, maxWidth: 'none', className: 'waylo-map-popup' })
      .setLngLat([sel.point.longitude, sel.point.latitude]).setDOMContent(popupBox).addTo(m);
    popup.current = p;
    if (!m.getBounds().contains([sel.point.longitude, sel.point.latitude])) m.easeTo({ center: [sel.point.longitude, sel.point.latitude] });
  }, [desktop, sel, popupBox]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-surface-container" data-testid="results-map">
      <div ref={box} className="absolute inset-0" />
      {desktop && sel && createPortal(<HotelMapCard h={sel} compact onClose={() => onSelect(null)} />, popupBox)}
      {!desktop && onList && (
        <button type="button" onClick={onList}
          className="absolute left-1/2 top-3 z-10 flex min-h-11 -translate-x-1/2 items-center gap-1.5 rounded-full bg-surface-container-lowest px-4 text-sm font-semibold text-on-surface shadow-card transition hover:bg-surface-container-high active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none">
          <span aria-hidden="true" className="material-symbols-outlined text-[18px]">view_list</span>
          {t('Liste')}
        </button>
      )}
      {!desktop && sel && (
        <div className="absolute inset-x-3 bottom-3 z-10">
          <HotelMapCard h={sel} compact={false} onClose={() => onSelect(null)} />
        </div>
      )}
    </div>
  );
}
