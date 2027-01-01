'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useT } from '@/lib/i18n-context';
import { orderLoyaltyLines, type LoyaltyEntry } from '@/lib/loyalty';
import { earnLine, pendingForOrder, type EarnOrder } from '@/lib/points-earn';

/** One read of "is earning on" per page, shared by every order card. */
let earningOn: Promise<boolean> | null = null;
const earningEnabled = () => (earningOn ??= api.get<{ earningEnabled?: boolean }>('/api/customers/me/loyalty?size=1')
  .then(r => r.data?.earningEnabled === true).catch(() => false));

/**
 * LOYALTY-CONTRACT.md 5: "Bu siparişte 1.250 puan kullanıldı" / "Bu siparişten 980 puan kazandınız" on the order card.
 * TOUR-TRUST-CONTRACT 7: a paid order whose points are not credited yet says how many it earns and when.
 */
export function OrderLoyaltyLines({ orderId, order }: { orderId: string; order?: EarnOrder }) {
  const { t, locale } = useT();
  const [lines, setLines] = useState<string[]>([]);

  useEffect(() => {
    let alive = true;
    Promise.all([api.get<LoyaltyEntry[]>(`/api/customers/me/loyalty/orders/${encodeURIComponent(orderId)}`), order ? earningEnabled() : Promise.resolve(false)])
      .then(([r, on]) => {
        if (!alive || !r.data) return;
        const out = orderLoyaltyLines(r.data, t, locale);
        const pending = on && order ? earnLine(t, pendingForOrder(order, r.data), locale) : null;
        setLines(pending ? [...out, pending] : out);
      })
      .catch(() => { /* points lines are optional */ });
    return () => { alive = false; };
  }, [orderId, order, t, locale]);

  if (lines.length === 0) return null;
  return (
    <div className="mt-1 text-xs text-primary" data-testid="order-loyalty">
      {lines.map(l => <p key={l}>{l}</p>)}
    </div>
  );
}
