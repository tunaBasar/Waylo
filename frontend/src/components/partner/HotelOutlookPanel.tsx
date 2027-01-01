'use client';

/**
 * D137: the start page of a hotel owner or manager. "Önümüzdeki 30 gün" per hotel (occupancy, sold nights, what the guests
 * paid) and the nights of the next 60 days that are not for sale, each with a link to the calendar. Only hotels the
 * caller may manage are in the answer (ROOM_MANAGE, D148).
 */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Card, StatusChip } from '@/components/partner/ui';
import { emptyDayLines, occupancyText, outlookApi, type Outlook } from '@/lib/hotel-outlook';
import { usePartner } from '@/lib/partner-context';

const tl = (n: number | string, c: string) => `${Number(n).toLocaleString('tr-TR', { maximumFractionDigits: 0 })} ${c === 'TRY' ? 'TL' : c}`;

function useOutlook(orgId: string | null | undefined, days: number, enabled: boolean) {
  const [state, setState] = useState<{ key: string; data: Outlook | null } | null>(null);
  const key = `${orgId}|${days}`;
  useEffect(() => {
    if (!orgId || !enabled) return;
    let alive = true;
    outlookApi.get(orgId, days).then(r => { if (alive) setState({ key, data: r.data ?? null }); }, () => { if (alive) setState({ key, data: null }); });
    return () => { alive = false; };
  }, [orgId, days, enabled, key]);
  return state?.key === key ? state.data : null;
}

export function HotelOutlookPanel({ enabled }: { enabled: boolean }) {
  const { organizationId, selectHotel } = usePartner();
  const month = useOutlook(organizationId, 30, enabled);
  const empty = emptyDayLines(useOutlook(organizationId, 60, enabled));
  if (!enabled || (!month && empty.length === 0)) return null;
  return (
    <section className="space-y-3" data-testid="hotel-outlook">
      {empty.length > 0 && (
        <Card className="border-warning p-4 space-y-2" data-testid="empty-days">
          <h2 className="font-semibold text-on-surface">Önümüzdeki 60 günde satılmayan günler</h2>
          <ul className="space-y-1">
            {empty.map(l => (
              <li key={l.key} className="flex flex-wrap items-center gap-2 text-sm">
                <StatusChip tone="warning" icon="event_busy" wrap>{l.text}</StatusChip>
                <Link href="/partner/calendar" onClick={() => selectHotel(l.hotelId)}
                  className="inline-flex min-h-11 items-center font-semibold text-primary underline">Takvimde düzelt</Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {month && month.hotels.length > 0 && (
        <Card className="p-4 space-y-2">
          <h2 className="font-semibold text-on-surface">Önümüzdeki 30 gün</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-on-surface-variant">
                  <th className="py-2 pr-3 font-medium">Otel</th>
                  <th className="py-2 pr-3 font-medium text-right">Doluluk</th>
                  <th className="py-2 pr-3 font-medium text-right">Satılan oda gecesi</th>
                  <th className="py-2 font-medium text-right">Misafirlerin ödediği</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/50">
                {month.hotels.map(h => (
                  <tr key={h.hotelId}>
                    <td className="py-2 pr-3 font-medium text-on-surface">{h.name}</td>
                    <td className="py-2 pr-3 text-right num">{h.availableNights > 0 ? occupancyText(h.occupancyPercent) : '-'}</td>
                    <td className="py-2 pr-3 text-right num">{h.wayloNights + h.ownNights} / {h.availableNights}</td>
                    <td className="py-2 text-right num">{h.revenue.length ? h.revenue.map(m => tl(m.amount, m.currency)).join(' + ') : '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-on-surface-variant">Satılan: Waylo ve telefonla girdiğiniz satışlar. Ödenen tutar Waylo satışlarıdır, komisyon düşülmeden.</p>
        </Card>
      )}
    </section>
  );
}
