'use client';

/**
 * D137 item 4 on Kazançlar (hotel): the same sentence and 1.500 TL example as /isletme, from the public rates endpoint.
 * Without an answer: the sentence without a day number and no example (nothing invented).
 */
import { useEffect, useState } from 'react';
import { fetchPublicPricing, hotelMoneySentence, hotelNightExampleText, type PublicPricing } from '@/lib/business-money';

export function HotelMoneyNote() {
  const [pricing, setPricing] = useState<PublicPricing | null>(null);
  useEffect(() => {
    let alive = true;
    void fetchPublicPricing(process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080').then(p => { if (alive) setPricing(p); });
    return () => { alive = false; };
  }, []);
  const rate = pricing?.rates.find(r => r.vertical === 'HOTEL')?.rate;
  return (
    <div className="space-y-1 text-xs text-on-surface-variant" data-testid="money-arrival-note">
      <p>{hotelMoneySentence(pricing?.payoutBusinessDays)}</p>
      {rate != null && <p data-testid="money-example">{hotelNightExampleText(rate)}</p>}
    </div>
  );
}
