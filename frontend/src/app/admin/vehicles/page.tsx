'use client';

import { useEffect, useState } from 'react';
import { DataTable, EmptyState, Field, LoadingRows, PageHeader, StatCard, StatusChip, Toolbar, inputClass } from '@/components/panel';
import { matchesQuery } from '@/lib/admin-review';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { CATEGORY_LABEL, TRANSMISSION_LABEL, FUEL_LABEL, adminSellability, adminSellabilityCounts, SELLABILITY_UNKNOWN_HINT } from '@/lib/car';

type VehicleCategory = 'ECONOMY' | 'COMPACT' | 'MIDSIZE' | 'FULLSIZE' | 'SUV' | 'MINIVAN' | 'LUXURY' | 'VAN';
type TransmissionType = 'AUTOMATIC' | 'MANUAL';
type FuelType = 'PETROL' | 'DIESEL' | 'LPG' | 'HYBRID' | 'ELECTRIC';

type AdminVehicle = {
  id: string;
  organizationId: string;
  organizationName?: string | null;
  homeBranchId: string;
  homeBranchName?: string | null;
  plateNumber: string;
  brand: string;
  model: string;
  year: number;
  category: VehicleCategory;
  transmission: TransmissionType;
  fuelType: FuelType;
  seatCount: number;
  active: boolean;
  sellable: boolean;
  /** False when the org lookup failed (F59): the status is unknown, not "Kiralanamaz". */
  sellabilityKnown?: boolean;
  missingDocuments: string[];
};

function AdminOnly() {
  return (
    <div className="text-center py-12">
      <span aria-hidden="true" className="material-symbols-outlined text-outline text-5xl mb-3 block">lock</span>
      <p className="text-on-surface-variant text-sm">Bu sayfa yalnızca yöneticiler içindir</p>
    </div>
  );
}

export default function AdminVehiclesPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const [vehicles, setVehicles] = useState<AdminVehicle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!isAdmin) return;
    api.get<AdminVehicle[]>('/api/admin/car-vehicles')
      .then(res => setVehicles(res.data))
      .catch((cause) => {
        const apiError = cause as ApiError;
        setError(apiError.message || 'Araçlar yüklenemedi.');
      })
      .finally(() => setLoading(false));
  }, [isAdmin]);

  if (!isAdmin) return <AdminOnly />;

  const counts = adminSellabilityCounts(vehicles);
  // 5.6: plate (spaces ignored), brand, model or company
  const shown = vehicles.filter(v => matchesQuery(query, v.plateNumber, v.brand, v.model, v.organizationName));

  return (
    <div className="space-y-space-md">
      <PageHeader title="Araç Yönetimi" actions={<span className="bg-tertiary-container text-on-tertiary-container text-xs font-semibold px-2.5 py-0.5 rounded-full">{vehicles.length}</span>} />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard label="Toplam Araç" icon="directions_car" value={vehicles.length} />
        <StatCard label="Kiralanabilir" icon="check_circle" value={counts.sellable} />
        <StatCard label="Kiralanamaz" icon="block" value={counts.notSellable}
          hint={counts.unknown > 0 ? `+${counts.unknown} bilinmiyor` : undefined} />
      </div>

      {counts.unknown > 0 && (
        <p className="rounded-lg bg-surface-container px-3 py-2 text-xs text-on-surface-variant">{SELLABILITY_UNKNOWN_HINT}</p>
      )}

      <Toolbar>
        <Field label="Araç ara" hint="Plaka, marka, model ya da işletme">
          <input type="search" className={inputClass} value={query} onChange={e => setQuery(e.target.value)} placeholder="Örnek: 34 ABC 123" />
        </Field>
      </Toolbar>

      {error && <p role="alert" className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{error}</p>}

      {loading ? (
        <LoadingRows />
      ) : (
        <DataTable<AdminVehicle>
          caption="Araçlar"
          rows={shown}
          rowKey={v => v.id}
          empty={<EmptyState bare icon="directions_car" title="Araç bulunamadı" />}
          columns={[
            {
              key: 'vehicle', header: 'Araç', primary: true,
              cell: vehicle => (
                <span className="block">
                  <span className="block font-semibold">{vehicle.brand} {vehicle.model}</span>
                  <span className="block text-xs font-normal text-on-surface-variant">Plaka: {vehicle.plateNumber}</span>
                </span>
              ),
            },
            {
              key: 'org', header: 'İşletme ve şube',
              cell: vehicle => (
                <span className="block text-xs">
                  <span className="block">{vehicle.organizationName || '-'}</span>
                  {vehicle.homeBranchName && <span className="block text-on-surface-variant">{vehicle.homeBranchName}</span>}
                </span>
              ),
            },
            {
              key: 'specs', header: 'Özellikler',
              cell: vehicle => (
                <span className="block text-xs text-on-surface-variant">
                  {CATEGORY_LABEL[vehicle.category] || vehicle.category} · {TRANSMISSION_LABEL[vehicle.transmission] || vehicle.transmission} · {FUEL_LABEL[vehicle.fuelType] || vehicle.fuelType}
                  <span className="block">Koltuk: <span className="tabular-nums">{vehicle.seatCount}</span> · Yıl: <span className="tabular-nums">{vehicle.year}</span></span>
                </span>
              ),
            },
            {
              key: 'status', header: 'Durum',
              cell: vehicle => (
                <span className="inline-flex flex-col items-end gap-1.5 md:items-start">
                  <span className="inline-flex flex-wrap justify-end gap-1.5 md:justify-start">
                    {vehicle.active ? <StatusChip tone="success">Aktif</StatusChip> : <StatusChip tone="neutral">Pasif</StatusChip>}
                    {adminSellability(vehicle) === 'SELLABLE' && <StatusChip tone="success" icon="key">Kiralanabilir</StatusChip>}
                    {adminSellability(vehicle) === 'UNKNOWN' && <StatusChip tone="neutral" icon="help">Durum bilinmiyor</StatusChip>}
                    {adminSellability(vehicle) === 'NOT_SELLABLE' && vehicle.missingDocuments?.length > 0 && (
                      <StatusChip tone="error" icon="description">Eksik belge: {vehicle.missingDocuments.length}</StatusChip>
                    )}
                  </span>
                  {vehicle.missingDocuments && vehicle.missingDocuments.length > 0 && (
                    <span className="block text-xs text-error">Eksik belgeler: {vehicle.missingDocuments.join(', ')}</span>
                  )}
                </span>
              ),
            },
          ]}
        />
      )}
    </div>
  );
}