'use client';

/**
 * Vehicles management page for CAR_RENTAL partner orgs.
 *
 * Implements section 4 of CAR-RENTAL-CONTRACT.md:
 * GET/POST /api/partner/organizations/{orgId}/vehicles
 * PUT /api/partner/organizations/{orgId}/vehicles/{id}
 */
import { useEffect, useRef, useState } from 'react';
import { usePartner } from '@/lib/partner-context';
import { useToast } from '@/components/Toast';
import {
  partnerCarApi,
  documentTypeLabel,
  type Vehicle,
  type VehicleCreateRequest,
  type VehicleUpdateRequest,
  type Category,
  type Transmission,
  type FuelType,
  CATEGORY_LABEL,
  TRANSMISSION_LABEL,
  FUEL_LABEL,
} from '@/lib/partner-car';
import { partnerErrorMessage } from '@/lib/partner';
import { Button, DataTable, EmptyState, Field, LoadingRows, PageHeader, Section, StatusChip, inputClass } from '@/components/partner/ui';

// Options come from the shared label maps, so every backend enum value is selectable.
const toOptions = <K extends string>(labels: Record<K, string>) =>
  (Object.keys(labels) as K[]).map(value => ({ value, label: labels[value] }));
const CATEGORY_OPTIONS: { value: Category; label: string }[] = toOptions(CATEGORY_LABEL);
const TRANSMISSION_OPTIONS: { value: Transmission; label: string }[] = toOptions(TRANSMISSION_LABEL);
const FUEL_OPTIONS: { value: FuelType; label: string }[] = toOptions(FUEL_LABEL);

function VehicleForm({ vehicle, organizationId, branches, onDone }: {
  vehicle?: Vehicle | null;
  organizationId: string;
  branches: { id: string; name: string }[];
  onDone: (saved: boolean) => void;
}) {
  const isEdit = !!vehicle;
  const toast = useToast();
  const [brand, setBrand] = useState(vehicle?.brand ?? '');
  const [model, setModel] = useState(vehicle?.model ?? '');
  const [plateNumber, setPlateNumber] = useState(vehicle?.plateNumber ?? '');
  const [year, setYear] = useState(vehicle?.year ?? new Date().getFullYear());
  const [seatCount, setSeatCount] = useState(vehicle?.seatCount ?? 5);
  const [category, setCategory] = useState<Category>(vehicle?.category ?? 'ECONOMY');
  const [transmission, setTransmission] = useState<Transmission>(vehicle?.transmission ?? 'MANUAL');
  const [fuel, setFuel] = useState<FuelType>(vehicle?.fuelType ?? 'PETROL');
  const [branchIdState, setBranchIdState] = useState(vehicle?.homeBranchId ?? (branches[0]?.id ?? ''));
  const [missingDocuments] = useState<string[]>(vehicle?.missingDocuments ?? []);
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    try {
      if (isEdit && vehicle) {
        const body: VehicleUpdateRequest = {
          brand: brand.trim() || undefined,
          model: model.trim() || undefined,
          plateNumber: plateNumber.trim() || undefined,
          year,
          seatCount,
          category,
          transmission,
          fuelType: fuel,
          homeBranchId: branchIdState || undefined,
        };
        await partnerCarApi.updateVehicle(organizationId, vehicle.id, body);
      } else {
        const body: VehicleCreateRequest = {
          homeBranchId: branchIdState,
          plateNumber: plateNumber.trim(),
          brand: brand.trim(),
          model: model.trim(),
          year,
          category,
          transmission,
          fuelType: fuel,
          seatCount,
        };
        await partnerCarApi.createVehicle(organizationId, body);
      }
      onDone(true);
    } catch (err) {
      toast.error(partnerErrorMessage(err, 'Araç kaydedilemedi'));
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return (
    <Section title={isEdit ? `${vehicle?.brand ?? ''} ${vehicle?.model ?? ''} düzenle`.trim() : 'Yeni araç'}>
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        <Field label="Marka">
          <input className={inputClass} value={brand} onChange={e => setBrand(e.target.value)} maxLength={60} />
        </Field>

        <Field label="Model">
          <input className={inputClass} value={model} onChange={e => setModel(e.target.value)} maxLength={60} />
        </Field>

        <Field label="Plaka">
          <input className={inputClass} value={plateNumber} onChange={e => setPlateNumber(e.target.value)} maxLength={20} />
        </Field>

        <Field label="Yıl">
          <input className={inputClass} type="number" min={1900} max={2030}
            value={year} onChange={e => setYear(Number(e.target.value))} />
        </Field>

        <Field label="Koltuk">
          <input className={inputClass} type="number" min={1} max={50}
            value={seatCount} onChange={e => setSeatCount(Number(e.target.value))} />
        </Field>

        <Field label="Kategori">
          <select className={inputClass} value={category} onChange={e => setCategory(e.target.value as Category)}>
            {CATEGORY_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </Field>

        <Field label="Vites">
          <select className={inputClass} value={transmission} onChange={e => setTransmission(e.target.value as Transmission)}>
            {TRANSMISSION_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </Field>

        <Field label="Yakıt">
          <select className={inputClass} value={fuel} onChange={e => setFuel(e.target.value as FuelType)}>
            {FUEL_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </Field>

        <Field label="Şube">
          <select className={inputClass} value={branchIdState} onChange={e => setBranchIdState(e.target.value)}>
            <option value="">Şube atanmadı</option>
            {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </Field>

        {isEdit && missingDocuments.length > 0 && (
          <div className="sm:col-span-2 rounded-lg border border-error-container p-3">
            <p className="text-sm text-error">Eksik belgeler:</p>
            <ul className="text-sm text-on-surface-variant list-disc ml-5 mt-1">
              {missingDocuments.map(d => <li key={d}>{documentTypeLabel(d)}</li>)}
            </ul>
          </div>
        )}

        <div className="sm:col-span-2 flex flex-wrap justify-end gap-2 border-t border-outline-variant pt-4">
          <Button type="button" variant="ghost" onClick={() => onDone(false)}>Vazgeç</Button>
          <Button type="submit" icon="check" disabled={saving}>
            {saving ? 'Kaydediliyor' : isEdit ? 'Güncelle' : 'Oluştur'}
          </Button>
        </div>
      </form>
    </Section>
  );
}

export default function VehiclesPage() {
  const { organizationId, loading: workspaceLoading, setHasUnsavedChanges } = usePartner();
  const toast = useToast();
  const [items, setItems] = useState<Vehicle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [branches, setBranches] = useState<{ id: string; name: string }[]>([]);
  // Bumped after a create or an edit: the list is fetched again (the walk saw "Henuz arac yok" after a 201).
  const [reloads, setReloads] = useState(0);
  // Row state lifted from the old card: the vehicle being edited and the active flag changed since the last fetch.
  const [editingId, setEditingId] = useState<string | null>(null);
  const [activeOverride, setActiveOverride] = useState<Record<string, boolean>>({});
  const toggleInFlight = useRef<Set<string>>(new Set());

  useEffect(() => {
    let alive = true;
    if (!organizationId) return;
    partnerCarApi.vehicles(organizationId)
      .then(res => {
        if (alive) {
          setItems(res.data ?? []);
          setActiveOverride({});
          setError(null);
        }
      })
      .catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Yüklenemedi'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [organizationId, reloads]);

  useEffect(() => {
    let alive = true;
    if (!organizationId) return;
    partnerCarApi.branches(organizationId)
      .then(res => { if (alive) setBranches(res.data ?? []); })
      .catch(() => { /* branches load optional */ });
    return () => { alive = false; };
  }, [organizationId]);

  if (workspaceLoading || loading) return <LoadingRows />;
  if (error) return <EmptyState icon="error" title="Yüklenemedi" description={error} />;

  const isActive = (v: Vehicle) => activeOverride[v.id] ?? v.active;
  const editing = items.find(v => v.id === editingId) ?? null;

  async function toggleActive(v: Vehicle) {
    if (!organizationId || toggleInFlight.current.has(v.id)) return;
    // Contract 4.9: stopping asks first.
    if (isActive(v) && !window.confirm(`${v.plateNumber} durdurulsun mı? Araç yeni aramalarda görünmez. Mevcut kiralamalar etkilenmez.`)) return;
    toggleInFlight.current.add(v.id);
    const active = isActive(v);
    try {
      if (active) {
        await partnerCarApi.deactivateVehicle(organizationId, v.id);
      } else {
        await partnerCarApi.activateVehicle(organizationId, v.id);
      }
      setActiveOverride(m => ({ ...m, [v.id]: !active }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'İşlem yapılamadı');
    } finally {
      toggleInFlight.current.delete(v.id);
    }
  }

  return (
    <div className="space-y-space-lg">
      <PageHeader
        title="Filo"
        subtitle="Araç yönetimi"
        actions={!showForm && (
          <Button icon="add" onClick={() => setShowForm(true)}>Yeni araç</Button>
        )}
      />

      {showForm && (
        <VehicleForm
          organizationId={organizationId!}
          branches={branches}
          onDone={(saved) => { setShowForm(false); if (saved) setReloads(n => n + 1); }}
        />
      )}

      {editing && (
        <VehicleForm
          key={editing.id}
          vehicle={editing}
          organizationId={organizationId!}
          branches={branches}
          onDone={(saved) => { setEditingId(null); setHasUnsavedChanges(false); if (saved) setReloads(n => n + 1); }}
        />
      )}

      {items.length === 0 ? (
        !showForm && (
          <EmptyState icon="directions_car" title="Henüz araç yok"
            description="Araç kiralama için araç tanımlayın."
            action={<Button icon="add" onClick={() => setShowForm(true)}>Araç ekle</Button>} />
        )
      ) : (
        <DataTable<Vehicle>
          caption="Araçlar"
          rows={items}
          rowKey={v => v.id}
          columns={[
            {
              key: 'vehicle', header: 'Araç', primary: true,
              cell: v => (
                <div className="min-w-0">
                  <p className="font-semibold text-on-surface">{v.brand} {v.model}</p>
                  <p className="num text-sm font-normal text-on-surface-variant">{v.plateNumber}</p>
                  {v.missingDocuments.length > 0 && (
                    <p className="text-xs font-normal text-error">
                      Eksik belgeler: {v.missingDocuments.map(d => documentTypeLabel(d)).join(', ')}
                    </p>
                  )}
                </div>
              ),
            },
            {
              key: 'spec', header: 'Özellikler',
              cell: v => <span className="text-sm">{CATEGORY_LABEL[v.category]} · {TRANSMISSION_LABEL[v.transmission]} · {FUEL_LABEL[v.fuelType]}</span>,
            },
            {
              key: 'branch', header: 'Şube',
              cell: v => v.homeBranchId ? (branches.find(b => b.id === v.homeBranchId)?.name ?? v.homeBranchId) : '-',
            },
            { key: 'status', header: 'Durum', cell: v => <StatusChip tone={isActive(v) ? 'success' : 'neutral'}>{isActive(v) ? 'Aktif' : 'Durduruldu'}</StatusChip> },
          ]}
          actions={v => editingId === v.id ? null : (
            <>
              <Button variant="secondary" onClick={() => { setShowForm(false); setEditingId(v.id); setHasUnsavedChanges(true); }}>Düzenle</Button>
              <Button variant="ghost" onClick={() => void toggleActive(v)}>{isActive(v) ? 'Durdur' : 'Başlat'}</Button>
            </>
          )}
        />
      )}
    </div>
  );
}
