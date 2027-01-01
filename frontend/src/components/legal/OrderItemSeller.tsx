'use client';

import { useEffect, useState } from 'react';
import { SellerBox } from '@/components/legal/SellerBox';
import { sellerFacts, type SellerFacts, type SellerItem } from '@/lib/seller-facts';
import { CarPriceLines } from '@/components/CarPriceLines';
import { useT } from '@/lib/i18n-context';

/** DECISIONS-3112 6.5: the seller box of one order item, resolving the provider from the hotel, bus or car API (best effort). */
export function OrderItemSeller({ item }: { item: SellerItem }) {
  const { t } = useT();
  const [facts, setFacts] = useState<SellerFacts | null>(null);
  const { id, vertical, hotelId, fulfillmentRef } = item;
  const airline = item.flight?.airline ?? null;
  const supplier = item.flight?.supplier ?? null;
  useEffect(() => {
    let alive = true;
    sellerFacts([{ id, vertical, hotelId, fulfillmentRef, agencyName: item.agencyName, tursabNumber: item.tursabNumber, flight: { airline, supplier } }], undefined, t)
      .then((r) => { if (alive) setFacts(r[id] ?? null); })
      .catch(() => { if (alive) setFacts(null); });
    return () => { alive = false; };
  }, [id, vertical, hotelId, fulfillmentRef, airline, supplier]);
  return (
    <>
      {facts?.carPrice && <CarPriceLines lines={facts.carPrice.priceLines} dailyRate={facts.carPrice.dailyRate} currency={facts.carPrice.currency} />}
      <SellerBox vertical={vertical} provider={facts?.provider} licence={facts?.licence} supplier={supplier} />
    </>
  );
}
