'use client';

/**
 * D133 "Gelenler" of the selected hotel (chain: the hotel switch): today's and tomorrow's arrivals, departures, in house,
 * any date. Waylo stays and own sales in one list, search by name, pages, print. No amounts.
 */
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Button, Card, EmptyState, LoadingRows, PageHeader, StatusChip, inputClass } from '@/components/partner/ui';
import { DateField } from '@/components/calendar/DateField';
import { usePartner } from '@/lib/partner-context';
import { canViewFinance } from '@/lib/partner-permissions';
import { partnerApi, partnerErrorMessage, type RoomType } from '@/lib/partner';
import { ownSalesApi } from '@/lib/own-sales-api';
import { OWN_SALE_ANCHOR, OWN_SALE_BUTTON, type OwnSale } from '@/lib/own-sales';
import { OwnSaleQuickForm } from './OwnSaleQuickForm';
import { OwnSaleGuestEdit } from './OwnSaleGuestEdit';
import { PartnerOpenRequests, PartnerSpecialRequest } from './PartnerSpecialRequest';
import { OPEN_REQUESTS_ANCHOR, OpenRequestsLine } from './OpenGuestRequests';
import { openHotelRequests, openRequestsElsewhere } from '@/lib/open-guest-requests';
import type { SpecialRequestView } from '@/lib/special-requests';
import { api } from '@/lib/api';
import {
  ARRIVAL_KIND_LABEL, NO_SHOW_TEXT, mergeArrivals, ownRow, sameOrderText, ownSaleOnList, rowHintText, rowTitle, scannedText, wayloRow,
  type ArrivalKind, type ArrivalRow, type WayloArrival,
} from '@/lib/hotel-arrivals';
import { cn } from '@/lib/utils';
import { useArrivalFacts } from '@/components/hotel/HotelArrivalFacts';
import { arrivalRowText } from '@/lib/hotel-arrival';

const PAGE = 50;
const enc = encodeURIComponent;
const todayIstanbul = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
const plus = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const trDay = (iso: string) => iso.split('-').reverse().join('.');

const PRESETS: { key: string; label: string; kind: ArrivalKind; offset: number }[] = [
  { key: 'today', label: 'Bugün gelenler', kind: 'ARRIVING', offset: 0 },
  { key: 'tomorrow', label: 'Yarın gelenler', kind: 'ARRIVING', offset: 1 },
  { key: 'out', label: 'Bugün çıkanlar', kind: 'DEPARTING', offset: 0 },
  { key: 'in', label: 'İçeride', kind: 'IN_HOUSE', offset: 0 },
];

type Loaded = { key: string; rows: ArrivalRow[]; total: number; error: string | null; own: OwnSale[]; types: RoomType[]; special: SpecialRequestView[] };

export function HotelArrivals({ compact = false }: { compact?: boolean }) {
  const { organizationId, hotelId, hotel, membership } = usePartner();
  const today = todayIstanbul();
  const [kind, setKind] = useState<ArrivalKind>('ARRIVING');
  const [day, setDay] = useState(today);
  // D149: "geliş 15.00 sonrası" on each arriving guest, from the hotel's own check-in start (Turkish panel)
  const arrivalFacts = useArrivalFacts(hotelId);
  const arrivalRow = arrivalRowText(arrivalFacts);
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [reload, setReload] = useState(0);
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const key = `${organizationId}|${hotelId}|${kind}|${day}|${query}|${page}|${reload}`;
  const [data, setData] = useState<Loaded | null>(null);

  useEffect(() => {
    if (!organizationId || !hotelId) return;
    let alive = true;
    const waylo = api.get<{ items: WayloArrival[]; total: number }>(
      `/api/partner/organizations/${enc(organizationId)}/hotel-arrivals?hotelId=${enc(hotelId)}&day=${day}&kind=${kind}&q=${enc(query)}&page=${page}&size=${PAGE}`);
    const own = page === 0 ? ownSalesApi.list(hotelId, plus(day, -1), day).then(r => r.data ?? [], () => []) : Promise.resolve([]);
    const types = partnerApi.roomTypes(hotelId).then(r => r.data ?? [], () => [] as RoomType[]);
    // goat's special requests (names per room, requests); an older server without the endpoint simply shows none
    const special = api.get<SpecialRequestView[]>(`/api/partner/organizations/${enc(organizationId)}/special-requests`)
      .then(r => r.data ?? [], () => [] as SpecialRequestView[]);
    Promise.all([waylo, own, types, special]).then(([w, o, t, sp]) => {
      if (!alive) return;
      const name = (id: string) => t.find(x => x.id === id)?.name ?? 'Oda';
      const rows = mergeArrivals(
        (w.data?.items ?? []).map(a => wayloRow(a, sp.find(s => s.orderItemId === a.orderItemId))),
        o.filter(s => ownSaleOnList(s, kind, day)).map(s => ownRow(s, name(s.roomTypeId))), query);
      setData({ key, rows, total: w.data?.total ?? 0, error: null, own: o, types: t, special: sp });
    }, e => { if (alive) setData({ key, rows: [], total: 0, error: partnerErrorMessage(e, 'Liste yüklenemedi'), own: [], types: [], special: [] }); });
    return () => { alive = false; };
  }, [organizationId, hotelId, kind, day, query, page, key]);

  // Siparişler links to /partner/arrivals#telefon-rezervasyonu: the form opens at once
  useEffect(() => {
    const fromHash = () => { if (window.location.hash === `#${OWN_SALE_ANCHOR}`) setAdding(true); };
    fromHash();
    window.addEventListener('hashchange', fromHash);
    return () => window.removeEventListener('hashchange', fromHash);
  }, []);

  const current = data?.key === key ? data : null;
  const pages = current ? Math.max(1, Math.ceil(current.total / PAGE)) : 1;
  const title = useMemo(() => `${ARRIVAL_KIND_LABEL[kind]}, ${trDay(day)}${hotel ? `, ${hotel.name}` : ''}`, [kind, day, hotel]);

  if (!hotelId) return <EmptyState icon="hotel" title="Önce bir otel seçin" description="Liste seçili otel için gösterilir." />;

  return (
    <section className="space-y-space-md" data-testid="hotel-arrivals">
      <PageHeader title={compact ? 'Bugünün misafirleri' : 'Gelenler'} subtitle={title}
        actions={<div className="flex flex-wrap gap-2 print:hidden">
          <Button variant="secondary" icon="call" className="min-h-11" aria-expanded={adding} onClick={() => setAdding(a => !a)}>{OWN_SALE_BUTTON}</Button>
          <Button variant="secondary" icon="print" className="min-h-11" onClick={() => window.print()}>Yazdır</Button>
        </div>} />
      {adding && (
        <div id={OWN_SALE_ANCHOR}><Card className="p-3 print:hidden">
          {!current ? <LoadingRows /> : current.types.length === 0
            ? <p className="text-sm text-on-surface-variant">Bu otelde satışta oda tipi yok, önce işletme sahibinin oda tipi eklemesi gerekir.</p>
            : <OwnSaleQuickForm hotelId={hotelId} roomTypes={current.types} roomTypeId={null} today={today}
                defaultCheckIn={day >= today ? day : today}
                onCancel={() => setAdding(false)} onSaved={() => { setAdding(false); setReload(n => n + 1); }} />}
        </Card></div>
      )}
      <OpenRequestsLine organizationId={organizationId} />
      <div className="flex flex-wrap gap-2 print:hidden" role="group" aria-label="Liste">
        {PRESETS.map(p => {
          const on = kind === p.kind && day === plus(today, p.offset);
          return (
            <button key={p.key} type="button" aria-pressed={on} onClick={() => { setKind(p.kind); setDay(plus(today, p.offset)); setPage(0); }}
              className={cn('min-h-11 rounded-full border px-4 text-sm font-medium', on ? 'border-primary bg-primary-container text-on-primary-container' : 'border-outline-variant hover:bg-surface-container-low active:bg-surface-container')}>
              {p.label}
            </button>
          );
        })}
      </div>
      {!compact && (
        <div className="flex flex-wrap items-end gap-2 print:hidden">
          <label className="flex flex-col gap-1 text-xs font-medium text-on-surface-variant">Liste
            <select className={cn(inputClass, 'min-h-11')} value={kind} onChange={e => { setKind(e.target.value as ArrivalKind); setPage(0); }}>
              {(Object.keys(ARRIVAL_KIND_LABEL) as ArrivalKind[]).map(k => <option key={k} value={k}>{ARRIVAL_KIND_LABEL[k]}</option>)}
            </select>
          </label>
          <div className="flex flex-col gap-1 text-xs font-medium text-on-surface-variant">Tarih
            <DateField kind="filter" ariaLabel="Tarih" value={day} onChange={v => { if (v) { setDay(v); setPage(0); } }} />
          </div>
          <form className="flex items-end gap-2" onSubmit={e => { e.preventDefault(); setQuery(q); setPage(0); }}>
            <label className="flex flex-col gap-1 text-xs font-medium text-on-surface-variant">Misafir adı
              <input className={cn(inputClass, 'min-h-11')} value={q} onChange={e => setQ(e.target.value)} />
            </label>
            <Button type="submit" variant="secondary" className="min-h-11">Ara</Button>
          </form>
        </div>
      )}
      {!current ? <LoadingRows /> : current.error ? <EmptyState icon="error" title="Yüklenemedi" description={current.error} /> : current.rows.length === 0 ? (
        <EmptyState icon="hotel" title="Bu listede misafir yok" description={`${ARRIVAL_KIND_LABEL[kind]}, ${trDay(day)}`} />
      ) : (
        <Card className="p-0">
          <ul className="divide-y divide-outline-variant/50">
            {current.rows.map(r => (
              <li key={r.key} className="flex flex-wrap items-start gap-x-3 gap-y-1 p-3 text-sm">
                <div className="min-w-[220px] flex-1">
                  <p className="font-semibold text-on-surface">{rowTitle(r)}</p>
                  <p className="text-on-surface-variant">
                    {r.roomType} · {r.rooms} oda{r.persons ? ` · ${r.persons} kişi` : ''} · {r.nights} gece ({trDay(r.checkIn)} - {trDay(r.checkOut)})
                    {r.orderCode ? ` · Sipariş ${r.orderCode}` : ''}
                  </p>
                  {sameOrderText(current.rows, r) && <p className="text-on-surface-variant" data-testid="arrival-same-order">{sameOrderText(current.rows, r)}</p>}
                  {r.phone && <p className="text-on-surface-variant">Tel. {r.phone}</p>}
                  {kind === 'ARRIVING' && arrivalRow && <p className="text-on-surface-variant" data-testid="row-arrival">{arrivalRow}</p>}
                  {r.source === 'WAYLO' && organizationId && current.special.some(s => `w:${s.orderItemId}` === r.key)
                    ? <PartnerSpecialRequest organizationId={organizationId} row={current.special.find(s => `w:${s.orderItemId}` === r.key)} onAnswered={() => setReload(n => n + 1)} />
                    : r.request && <p className="text-on-surface">Özel istek: {r.request}</p>}
                  {r.note && <p className="text-on-surface-variant">Not: {r.note}</p>}
                  {rowHintText(r) && <p className="text-xs text-on-surface-variant print:hidden" data-testid="row-hint">{rowHintText(r)}</p>}
                  {r.source === 'OWN' && editingId === r.key && (() => {
                    const sale = current.own.find(s => `o:${s.id}` === r.key);
                    return sale ? <OwnSaleGuestEdit hotelId={hotelId} sale={sale} onDone={saved => { setEditingId(null); if (saved) setReload(n => n + 1); }} /> : null;
                  })()}
                </div>
                <div className="flex flex-col items-start gap-1">
                  <StatusChip tone={r.source === 'WAYLO' ? 'success' : 'info'}>{r.paidText}</StatusChip>
                  {r.source === 'WAYLO' && (r.scannedAt
                    ? <StatusChip tone="success" icon="how_to_reg">{scannedText(r.scannedAt)}</StatusChip>
                    : r.noShow ? <StatusChip tone="warning">Gelmedi</StatusChip>
                      : <Link href="/partner/redeem" className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline print:hidden">Kodu okut</Link>)}
                  {r.source === 'OWN' && editingId !== r.key && (
                    <Button variant="ghost" icon="edit" className="min-h-11 print:hidden" onClick={() => setEditingId(r.key)}>Bilgileri düzelt</Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {current && current.total > PAGE && (
        <div className="flex items-center justify-between print:hidden">
          <Button variant="secondary" disabled={page === 0} onClick={() => setPage(p => p - 1)}>Önceki</Button>
          <span className="text-sm text-on-surface-variant">Sayfa {page + 1} / {pages}</span>
          <Button variant="secondary" disabled={page + 1 >= pages} onClick={() => setPage(p => p + 1)}>Sonraki</Button>
        </div>
      )}
      {current && organizationId && (() => {
        const shown = new Set(current.rows.filter(r => r.source === 'WAYLO').map(r => r.key.slice(2)));
        const later = openRequestsElsewhere(openHotelRequests(current.special), shown);
        return later.length > 0 && (
          <div id={OPEN_REQUESTS_ANCHOR} className="scroll-mt-4 print:hidden">
            <PartnerOpenRequests organizationId={organizationId} rows={later} onAnswered={() => setReload(n => n + 1)} />
          </div>
        );
      })()}
      {canViewFinance(membership) && <p className="text-xs text-on-surface-variant" data-testid="no-show-text">{NO_SHOW_TEXT}</p>}
    </section>
  );
}
