'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useT } from '@/lib/i18n-context';
import { orderLoyaltyLines, type LoyaltyEntry } from '@/lib/loyalty';

/** LOYALTY-CONTRACT.md 5: "Bu siparişte 1.250 puan kullanıldı" / "Bu siparişten 980 puan kazandınız" on the order card. */
export function OrderLoyaltyLines({ orderId }: { orderId: string }) {
  const { t, locale } = useT();
  const [lines, setLines] = useState<string[]>([]);

  useEffect(() => {
    let alive = true;
    api.get<LoyaltyEntry[]>(`/api/customers/me/loyalty/orders/${encodeURIComponent(orderId)}`)
      .then(r => { if (alive && r.data) setLines(orderLoyaltyLines(r.data, t, locale)); })
      .catch(() => { /* points lines are optional */ });
    return () => { alive = false; };
  }, [orderId, t, locale]);

  if (lines.length === 0) return null;
  return (
    <div className="mt-1 text-xs text-primary" data-testid="order-loyalty">
      {lines.map(l => <p key={l}>{l}</p>)}
    </div>
  );
}
