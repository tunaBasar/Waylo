'use client';

import { useEffect, useState } from 'react';
import { SellerBox } from '@/components/legal/SellerBox';
import { sellerFacts, type SellerFacts, type SellerItem } from '@/lib/seller-facts';

/** DECISIONS-3112 6.5: the seller box of one order item, resolving the provider from the hotel or bus API (best effort). */
export function OrderItemSeller({ item }: { item: SellerItem }) {
  const [facts, setFacts] = useState<SellerFacts | null>(null);
  const { id, vertical, hotelId, fulfillmentRef } = item;
  const airline = item.flight?.airline ?? null;
  useEffect(() => {
    let alive = true;
    sellerFacts([{ id, vertical, hotelId, fulfillmentRef, flight: { airline } }])
      .then((r) => { if (alive) setFacts(r[id] ?? null); })
      .catch(() => { if (alive) setFacts(null); });
    return () => { alive = false; };
  }, [id, vertical, hotelId, fulfillmentRef, airline]);
  return <SellerBox vertical={vertical} provider={facts?.provider} licence={facts?.licence} />;
}
