'use client';

/**
 * y10-3 (01.01.2027): "Plaka: 34 ABC 123 (değişebilir)" under a bus ticket, from 24 hours before the departure
 * (package-booking reads it from bus-service at display time). Nothing when the plate is not known yet.
 */
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useT } from '@/lib/i18n-context';

export const PLATE_LINE = 'Plaka: {plate} (değişebilir)';

interface BusPlate { orderItemId: string; plate: string; readAt: string }

export function BusPlateLine({ orderId, itemId }: { orderId: string; itemId: string }) {
  const { t } = useT();
  const [plate, setPlate] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    api.get<BusPlate[]>(`/api/orders/${encodeURIComponent(orderId)}/bus-plates`)
      .then(r => { if (alive) setPlate((r.data ?? []).find(p => p.orderItemId === itemId)?.plate ?? null); })
      .catch(() => { /* no plate line */ });
    return () => { alive = false; };
  }, [orderId, itemId]);
  if (!plate) return null;
  return <p className="text-sm font-semibold text-on-surface" data-testid="bus-plate">{t(PLATE_LINE, { plate })}</p>;
}
