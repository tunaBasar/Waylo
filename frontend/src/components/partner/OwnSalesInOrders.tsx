'use client';

/**
 * Orders page of a hotel: the rooms the hotel sold itself (telephone, reception) next to the Waylo orders, so the
 * reception sees everybody who arrives. Marked "Telefon/resepsiyon", read only here; the button opens the form in
 * "Gelenler" (every hotel role may add there, the reception answers the phone).
 */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Section, StatusChip } from '@/components/partner/ui';
import { OWN_SALE_ANCHOR, OWN_SALE_BUTTON, ownSaleSummary, upcomingOwnSales, type OwnSale } from '@/lib/own-sales';
import { ownSalesApi } from '@/lib/own-sales-api';
import { partnerApi, partnerErrorMessage, type RoomType } from '@/lib/partner';

const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

export function OwnSalesInOrders({ hotelId, from, to, today }: { hotelId: string; from: string; to: string; today: string }) {
  const start = from || today;
  const end = to || addDays(start, 30);
  const key = `${hotelId}|${start}|${end}`;
  const [state, setState] = useState<{ key: string; sales: OwnSale[]; types: RoomType[]; error: string | null } | null>(null);

  useEffect(() => {
    let alive = true;
    Promise.all([ownSalesApi.list(hotelId, start, end), partnerApi.roomTypes(hotelId).catch(() => ({ data: [] as RoomType[] }))])
      .then(([s, rt]) => { if (alive) setState({ key, sales: s.data ?? [], types: rt.data ?? [], error: null }); })
      .catch(e => { if (alive) setState({ key, sales: [], types: [], error: partnerErrorMessage(e, 'Telefon rezervasyonları yüklenemedi') }); });
    return () => { alive = false; };
  }, [hotelId, start, end, key]);

  const current = state?.key === key ? state : null;
  const list = current ? upcomingOwnSales(current.sales, start) : [];
  const typeName = (id: string) => current?.types.find(t => t.id === id)?.name ?? 'Oda';

  return (
    <Section title="Telefon ve resepsiyon rezervasyonları"
      description={from || to ? 'Seçili tarihlerde kaldığı geceler olanlar.' : 'Önümüzdeki 30 günde gelecek misafirler.'}
      actions={<Link href={`/partner/arrivals#${OWN_SALE_ANCHOR}`}
        className="inline-flex min-h-11 items-center gap-1 rounded-full border border-outline px-4 text-sm font-medium text-on-surface hover:bg-surface-container-high active:bg-surface-container-highest">
        <span aria-hidden="true" className="material-symbols-outlined text-[18px]">call</span>{OWN_SALE_BUTTON}</Link>}>
      {!current ? <p className="text-sm text-on-surface-variant">Yükleniyor</p>
        : current.error ? <p role="alert" className="text-sm text-error">{current.error}</p>
        : list.length === 0 ? <p className="text-sm text-on-surface-variant">Bu tarihlerde telefonla veya resepsiyonda girilmiş rezervasyon yok.</p>
        : (
          <ul className="divide-y divide-outline-variant/50" data-testid="own-sales-in-orders">
            {list.map(s => (
              <li key={s.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                <StatusChip tone="info" icon="call">Telefon/resepsiyon</StatusChip>
                <span className="font-medium text-on-surface">{s.guestName || 'Telefon rezervasyonu, misafir adı girilmedi'}</span>
                <span className="text-on-surface-variant">{typeName(s.roomTypeId)}: {ownSaleSummary(s)}</span>
                {s.note && <span className="w-full text-xs text-on-surface-variant">{s.note}</span>}
              </li>
            ))}
          </ul>
        )}
    </Section>
  );
}
