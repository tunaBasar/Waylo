'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useT } from '@/lib/i18n-context';
import { arrivalLines, type ArrivalFacts } from '@/lib/hotel-arrival';
import { HOTEL_DESK_TITLE, HOTEL_MINOR_GUEST_TEXT, hotelDeskLines } from '@/lib/hotel-desk';

const cache = new Map<string, Promise<ArrivalFacts | null>>();

/** D149: the hotel's arrival facts, read once per hotel and page (null when the hotel cannot be read). */
export function loadArrivalFacts(hotelId: string): Promise<ArrivalFacts | null> {
  let p = cache.get(hotelId);
  if (!p) {
    p = api.get<ArrivalFacts>(`/api/hotels/${encodeURIComponent(hotelId)}/arrival-facts`).then(r => r.data ?? null, () => null);
    cache.set(hotelId, p);
  }
  return p;
}

export function useArrivalFacts(hotelId: string | null | undefined): ArrivalFacts | null | undefined {
  const [facts, setFacts] = useState<{ id: string; f: ArrivalFacts | null } | null>(null);
  useEffect(() => {
    if (!hotelId) return;
    let alive = true;
    void loadArrivalFacts(hotelId).then(f => { if (alive) setFacts({ id: hotelId, f }); });
    return () => { alive = false; };
  }, [hotelId]);
  return facts && facts.id === hotelId ? facts.f : undefined;
}

/**
 * D149 on the hotel page and the offer: check-in, check-out and the deposit for extras as the hotel stated them, or the
 * one "not stated" sentence. Nothing while loading; nothing when the facts cannot be read (no guess).
 */
export function HotelArrivalFacts({ hotelId, className = '' }: { hotelId: string | null | undefined; className?: string }) {
  const { t } = useT();
  const facts = useArrivalFacts(hotelId);
  if (facts === undefined || facts === null) return null;
  return (
    <div className={`rounded-xl bg-surface-container-low p-3 text-sm ${className}`} data-testid="hotel-arrival-facts">
      <p className="font-semibold text-on-surface">{t('Giriş ve çıkış')}</p>
      <ul className="mt-1 space-y-0.5 text-on-surface-variant">
        {arrivalLines(facts, t).map(l => <li key={l}>{l}</li>)}
      </ul>
    </div>
  );
}

/** i7-3 + D149 "At the hotel desk" on a paid hotel voucher: QR or short code, identity, then the hotel's arrival facts. */
export function HotelDeskBlock({ hotelId, hasShortCode }: { hotelId: string | null | undefined; hasShortCode: boolean }) {
  const { t } = useT();
  const facts = useArrivalFacts(hotelId);
  return (
    <div className="rounded-lg bg-surface-container-lowest p-3" data-testid="hotel-desk">
      <p className="text-sm font-semibold text-on-surface">{t(HOTEL_DESK_TITLE)}</p>
      <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-on-surface-variant">
        {hotelDeskLines(hasShortCode, t, facts ? arrivalLines(facts, t) : null).map(l => <li key={l}>{l}</li>)}
      </ul>
    </div>
  );
}

/** D149 in "Kısaca": the hotel's arrival lines under a hotel item, same look as the other summary lines. */
export function ArrivalSummaryLines({ hotelId }: { hotelId: string | null | undefined }) {
  const { t } = useT();
  const facts = useArrivalFacts(hotelId);
  // z8: the minor-guest line shows also when the hotel stated no arrival facts
  const lines = [...(facts ? arrivalLines(facts, t) : []), t(HOTEL_MINOR_GUEST_TEXT)];
  return <>{lines.map(l => <p key={l} className="text-on-surface-variant" data-testid="order-summary-arrival">{l}</p>)}</>;
}
