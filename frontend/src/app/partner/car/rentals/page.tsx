'use client';

/**
 * Rentals list page for CAR_RENTAL partner orgs.
 *
 * Implements section 6 of CAR-RENTAL-CONTRACT.md:
 * GET /api/partner/organizations/{orgId}/rentals
 */
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { appendPage, countText } from '@/lib/bus-trip-list';
import { Button, Field, inputClass } from '@/components/partner/ui';
import { DateField } from '@/components/calendar/DateField';
import { usePartner } from '@/lib/partner-context';
import { partnerCarApi, type Rental, formatDriverLicence, rentalStatusChip, rentalWho, CATEGORY_LABEL, TRANSMISSION_LABEL, formatLocalDateTime, formatMoney } from '@/lib/partner-car';
import { categoryGearboxLabel } from '@/lib/panel-labels';
import { DataTable, EmptyState, LoadingRows, PageHeader, StatusChip } from '@/components/partner/ui';
import Link from 'next/link';
import { carPaymentLabels, yearAgo, type RentalState, type ReturnPhase } from '@/lib/car-return';
import { ESCROW_STATE_LABEL, partnerApi } from '@/lib/partner';
import { todayInIstanbul } from '@/lib/istanbul-time';
import { ReturnTabs } from '@/components/partner/car/ReturnTabs';
import { HandOverButton } from '@/components/partner/car/HandOverButton';
import { PartnerSpecialRequestNote } from '@/components/partner/PartnerSpecialRequest';

const PHASES: ReturnPhase[] = ['TO_PICK_UP', 'ON_RENT', 'RETURN_PENDING', 'COMPLETED', 'CANCELLED'];

/** Filters in the URL; the default tab is the daily work, pickups soonest first. */
function rentalListQuery(get: (k: string) => string | null, page: number, size = 50): { phase: ReturnPhase; q: string; day: string; query: string } {
  const raw = get('phase') as ReturnPhase | null;
  const phase = raw && PHASES.includes(raw) ? raw : 'TO_PICK_UP';
  const q = get('q') ?? '';
  const d = get('day');
  const day = d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : '';
  const s = new URLSearchParams({ phase, page: String(page), size: String(size) });
  if (q.trim().length >= 2) s.set('q', q.trim());
  if (day) s.set('day', day);
  return { phase, q, day, query: s.toString() };
}

export default function RentalsPage() {
  return <Suspense fallback={<LoadingRows />}><RentalsContent /></Suspense>;
}

function RentalsContent() {
  const { organizationId, loading: workspaceLoading } = usePartner();
  const router = useRouter();
  const search = useSearchParams();
  const filters = rentalListQuery(k => search.get(k), 0);
  const filterKey = filters.query;
  const [counts, setCounts] = useState<Partial<Record<ReturnPhase, number>>>({});
  const [total, setTotal] = useState(0);
  const [pageNo, setPageNo] = useState(0);
  const [more, setMore] = useState(false);
  const [query, setQuery] = useState(filters.q);
  const go = (p: { phase?: ReturnPhase; q?: string; day?: string }) => {
    const s = new URLSearchParams();
    const phase = p.phase ?? filters.phase;
    if (phase !== 'TO_PICK_UP') s.set('phase', phase);
    const q = p.q ?? filters.q;
    if (q.trim()) s.set('q', q.trim());
    const day = p.day ?? filters.day;
    if (day) s.set('day', day);
    const str = s.toString();
    router.replace(`/partner/car/rentals${str ? `?${str}` : ''}`, { scroll: false });
  };
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rentals, setRentals] = useState<Rental[]>([]);
  const [branches, setBranches] = useState<{ id: string; name: string }[]>([]);
  const [vehicles, setVehicles] = useState<{ id: string; plateNumber: string }[]>([]);
  const [states, setStates] = useState<Record<string, RentalState>>({});
  // s2-3: payment-service is the one source of the money state, in the words of Kazançlar (by order id)
  const [money, setMoney] = useState<Record<string, string>>({});
  const tab = filters.phase;
  const setTab = (t: ReturnPhase) => go({ phase: t });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let alive = true;
    if (!organizationId) return;
    Promise.all([
      partnerCarApi.rentalPage(organizationId, filterKey),
      partnerCarApi.branches(organizationId),
      partnerApi.earnings(organizationId, { from: yearAgo(todayInIstanbul()) })
        .then(r => carPaymentLabels(r.data?.items ?? [], ESCROW_STATE_LABEL)).catch(() => ({} as Record<string, string>)),
      partnerCarApi.vehicles(organizationId).catch(() => ({ data: [] as { id: string; plateNumber: string }[] })),
    ]).then(([rentalsRes, branchesRes, moneyRes, vehiclesRes]) => {
      if (alive) {
        setVehicles(vehiclesRes.data ?? []);
        setRentals(rentalsRes.data?.items ?? []);
        setCounts(rentalsRes.data?.counts ?? {});
        setTotal(rentalsRes.data?.total ?? 0);
        setPageNo(0);
        setBranches(branchesRes.data ?? []);
        setStates(Object.fromEntries((rentalsRes.data?.states ?? []).map(s => [s.rentalId, s])));
        setMoney(moneyRes);
        setError(null);
      }
    }).catch(e => {
      if (alive) setError(e instanceof Error ? e.message : 'Yüklenemedi');
    }).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [organizationId, filterKey, version]);

  async function loadMore() {
    if (!organizationId) return;
    setMore(true);
    try {
      const r = await partnerCarApi.rentalPage(organizationId, rentalListQuery(k => search.get(k), pageNo + 1).query);
      setRentals(prev => appendPage(prev, r.data?.items ?? []));
      setStates(prev => ({ ...prev, ...Object.fromEntries((r.data?.states ?? []).map(s => [s.rentalId, s])) }));
      setTotal(r.data?.total ?? total);
      setPageNo(pageNo + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Yüklenemedi');
    } finally {
      setMore(false);
    }
  }

  if (workspaceLoading || loading) return <LoadingRows />;
  if (error) return <EmptyState icon="error" title="Yüklenemedi" description={error} />;

  const phaseOf = (r: Rental): ReturnPhase => states[r.id]?.phase ?? (r.status === 'CANCELLED' ? 'CANCELLED' : 'TO_PICK_UP');
  const tabOf = phaseOf;
  const shown = rentals.filter(r => tabOf(r) === tab);
  const count = countText(rentals.length, total, 'kiralama');
  const anyRental = Object.values(counts).some(n => (n ?? 0) > 0);
  const overdue = counts.RETURN_PENDING ?? 0;

  return (
    <div className="space-y-space-lg">
      <PageHeader
        title="Kiralamalar"
        subtitle="Müşteri kiralamaları"
      />

      {overdue > 0 && (
        <p role="status" className="rounded-xl bg-error-container p-3 text-sm text-on-error-container">
          <span className="num">{overdue}</span> kiralamanın dönüş onayı bekliyor. Dönüşü kaydettiğinizde ödemeniz size aktarılır.
        </p>
      )}

      {anyRental && <ReturnTabs tab={tab} counts={counts} onChange={setTab} panelId="rental-tab-panel" />}
      {anyRental && (
        <div className="flex flex-wrap items-end gap-3">
          <form className="flex items-end gap-2" onSubmit={e => { e.preventDefault(); go({ q: query }); }}>
            <Field label="Ara"><input type="search" className={inputClass} value={query} onChange={e => setQuery(e.target.value)}
              placeholder="Sipariş kodu, sürücü, plaka" aria-label="Sipariş kodu, sürücü adı veya plaka" /></Field>
            <Button type="submit" variant="secondary">Ara</Button>
          </form>
          <Field label="Alış veya dönüş günü"><DateField kind="filter" ariaLabel="Alış veya dönüş günü" value={filters.day} onChange={v => go({ day: v })} /></Field>
          <p className="text-sm text-on-surface-variant" role="status">{count.text}</p>
        </div>
      )}

      {!anyRental ? (
        <EmptyState icon="receipt_long" title="Henüz kiralama yok"
          description="QR kod ile başlangıç yapıldığında kiralamalar burada görünecek." />
      ) : shown.length === 0 ? (
        <div id="rental-tab-panel" role="tabpanel" aria-labelledby={`rental-tab-${tab}`}>
          <EmptyState icon="receipt_long" title="Bu sekmede kiralama yok" description="Diğer sekmelere bakabilirsiniz." />
        </div>
      ) : (
        <div id="rental-tab-panel" role="tabpanel" aria-labelledby={`rental-tab-${tab}`}>
        <DataTable<Rental>
          caption="Kiralamalar"
          rows={shown}
          rowKey={r => r.id}
          columns={[
            {
              key: 'rental', header: 'Kiralama', primary: true,
              cell: r => (
                <div className="min-w-0">
                  <p className="font-semibold text-on-surface">{rentalWho(r, vehicles).driver}</p>
                  <p className="text-sm font-normal text-on-surface-variant">
                    {[rentalWho(r, vehicles).orderCode, rentalWho(r, vehicles).plate, rentalWho(r, vehicles).phone].filter(Boolean).join(' · ')}
                  </p>
                  <p className="num text-sm font-normal text-on-surface-variant">
                    {formatLocalDateTime(r.pickupAt)} - {formatLocalDateTime(r.returnAt)}
                  </p>
                  {(r.status === 'HELD' || r.status === 'CONFIRMED') && (
                    <p className="text-sm font-normal text-on-surface-variant">
                      {formatDriverLicence(r.driverLicence)}
                    </p>
                  )}
                  <PartnerSpecialRequestNote refId={r.id} />
                </div>
              ),
            },
            {
              key: 'branches', header: 'Alış / Dönüş',
              cell: r => (
                <span className="block text-sm">
                  Alış: {branches.find(b => b.id === r.pickupBranchId)?.name ?? r.pickupBranchId}
                  <span className="block">Dönüş: {branches.find(b => b.id === r.returnBranchId)?.name ?? r.returnBranchId}</span>
                </span>
              ),
            },
            {
              key: 'vehicle', header: 'Kategori',
              cell: r => <span className="text-sm">{categoryGearboxLabel(CATEGORY_LABEL, TRANSMISSION_LABEL, r.category, r.transmission)}<span className="num block text-on-surface-variant">Süresi: {r.chargeableDays} gün</span></span>,
            },
            {
              key: 'amount', header: 'Tutar', numeric: true,
              cell: r => (
                <span className="block text-sm">
                  <span className="num-strong block">Toplam: {formatMoney(r.totalAmount, r.currency)}</span>
                  <span className="num block text-on-surface-variant">Günlük: {formatMoney(r.dailyRate, r.currency)}</span>
                  {r.oneWayFee > 0 && <span className="num block text-on-surface-variant">Tek yön ücreti: {formatMoney(r.oneWayFee, r.currency)}</span>}
                  <span className="num block text-xs text-on-surface-variant">Garanti: {formatMoney(r.depositAmount, r.currency)}</span>
                </span>
              ),
            },
            { key: 'status', header: 'Durum', cell: r => (
              <span className="block space-y-1">
                <StatusChip tone={rentalStatusChip(r).tone}>{rentalStatusChip(r).label}</StatusChip>
                {r.orderCorrelationId && money[r.orderCorrelationId] && (
                  <Link href="/partner/earnings" className="block text-xs text-on-surface-variant underline">{money[r.orderCorrelationId]}</Link>
                )}
              </span>
            ) },
            {
              key: 'return', header: 'Teslim / Dönüş',
              cell: r => {
                const p = phaseOf(r);
                // z2 / D140: hand over from the card with the customer's code
                if (p === 'TO_PICK_UP' && r.status === 'CONFIRMED' && organizationId) {
                  // s2-3: right after the handover the rental's page opens with the pickup photos (seen by the customer and in D134)
                  return <HandOverButton organizationId={organizationId}
                    onDone={() => { setVersion(v => v + 1); router.push(`/partner/car/rentals/${encodeURIComponent(r.id)}/return#teslim-fotograflari`); }} />;
                }
                if (p === 'CANCELLED' || (p === 'TO_PICK_UP' && new Date(r.pickupAt) > new Date())) return null;
                return (
                  <Link href={`/partner/car/rentals/${encodeURIComponent(r.id)}/return`}
                    className="inline-flex min-h-11 items-center rounded-2xl px-3 text-sm font-semibold text-primary hover:bg-surface-container-low active:bg-surface-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
                    {p === 'COMPLETED' ? 'Dönüş kaydı' : 'Dönüşü kaydet'}
                  </Link>
                );
              },
            },
          ]}
        />
        </div>
      )}
      {count.more && (
        <Button variant="secondary" className="min-h-12 w-full" disabled={more} onClick={() => void loadMore()}>
          {more ? 'Yükleniyor...' : 'Daha fazla göster'}
        </Button>
      )}
    </div>
  );
}
