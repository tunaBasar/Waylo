'use client';

/**
 * Rentals list page for CAR_RENTAL partner orgs.
 *
 * Implements section 6 of CAR-RENTAL-CONTRACT.md:
 * GET /api/partner/organizations/{orgId}/rentals
 */
import { useEffect, useState } from 'react';
import { usePartner } from '@/lib/partner-context';
import { partnerCarApi, type Rental, formatDriverLicence, rentalStatusChip, rentalWho, CATEGORY_LABEL, TRANSMISSION_LABEL, formatLocalDateTime, formatMoney } from '@/lib/partner-car';
import { categoryGearboxLabel } from '@/lib/panel-labels';
import { DataTable, EmptyState, LoadingRows, PageHeader, StatusChip } from '@/components/partner/ui';
import Link from 'next/link';
import { MONEY_LABEL, type CarMoney, type RentalState, type ReturnPhase } from '@/lib/car-return';
import { carReturnApi } from '@/lib/car-return-api';
import { ReturnTabs } from '@/components/partner/car/ReturnTabs';
import { PartnerSpecialRequestNote } from '@/components/partner/PartnerSpecialRequest';

export default function RentalsPage() {
  const { organizationId, loading: workspaceLoading } = usePartner();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rentals, setRentals] = useState<Rental[]>([]);
  const [branches, setBranches] = useState<{ id: string; name: string }[]>([]);
  const [vehicles, setVehicles] = useState<{ id: string; plateNumber: string }[]>([]);
  const [states, setStates] = useState<Record<string, RentalState>>({});
  const [money, setMoney] = useState<Record<string, CarMoney>>({});
  const [tab, setTab] = useState<ReturnPhase>('TO_PICK_UP');

  useEffect(() => {
    let alive = true;
    if (!organizationId) return;
    Promise.all([
      partnerCarApi.rentals(organizationId),
      partnerCarApi.branches(organizationId),
      carReturnApi.states(organizationId).catch(() => ({ data: [] as RentalState[] })),
      carReturnApi.money(organizationId).catch(() => ({ data: [] as CarMoney[] })),
      partnerCarApi.vehicles(organizationId).catch(() => ({ data: [] as { id: string; plateNumber: string }[] })),
    ]).then(([rentalsRes, branchesRes, statesRes, moneyRes, vehiclesRes]) => {
      if (alive) {
        setVehicles(vehiclesRes.data ?? []);
        setRentals(rentalsRes.data ?? []);
        setBranches(branchesRes.data ?? []);
        setStates(Object.fromEntries((statesRes.data ?? []).map(s => [s.rentalId, s])));
        setMoney(Object.fromEntries((moneyRes.data ?? []).map(m => [m.rentalId, m])));
        setError(null);
      }
    }).catch(e => {
      if (alive) setError(e instanceof Error ? e.message : 'Yüklenemedi');
    }).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [organizationId]);

  if (workspaceLoading || loading) return <LoadingRows />;
  if (error) return <EmptyState icon="error" title="Yüklenemedi" description={error} />;

  const phaseOf = (r: Rental): ReturnPhase => states[r.id]?.phase ?? (r.status === 'CANCELLED' ? 'CANCELLED' : 'TO_PICK_UP');
  const tabOf = phaseOf;
  const counts: Partial<Record<ReturnPhase, number>> = {};
  rentals.forEach(r => { const p = tabOf(r); counts[p] = (counts[p] ?? 0) + 1; });
  const shown = rentals.filter(r => tabOf(r) === tab);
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

      {rentals.length > 0 && <ReturnTabs tab={tab} counts={counts} onChange={setTab} panelId="rental-tab-panel" />}

      {rentals.length === 0 ? (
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
                {money[r.id] && <span className="block text-xs text-on-surface-variant">{MONEY_LABEL[money[r.id].state]}</span>}
              </span>
            ) },
            {
              key: 'return', header: 'Dönüş',
              cell: r => {
                const p = phaseOf(r);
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
    </div>
  );
}
