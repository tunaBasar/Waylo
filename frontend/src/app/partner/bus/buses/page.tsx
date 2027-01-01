'use client';

/** Buses of a BUS partner org: create, activate/deactivate, see missing documents. */
import { useEffect, useRef, useState } from 'react';
import { usePartner } from '@/lib/partner-context';
import { partnerBusApi, busErrorMessage, BUS_DOC_LABEL, LAYOUT_LABEL, type BusUnit, type SeatLayout } from '@/lib/bus';
import { useToast } from '@/components/Toast';
import { ACCESS_OPTIONS } from '@/lib/bus-access';
import { Button, DataTable, EmptyState, Field, LoadingRows, PageHeader, Section, StatusChip, inputClass } from '@/components/partner/ui';
import { firstProblem } from '@/lib/form-gate';

function BusForm({ organizationId, onDone }: { organizationId: string; onDone: (saved: boolean) => void }) {
  const [form, setForm] = useState({ plateNumber: '', brand: '', model: '', year: String(new Date().getFullYear()), layout: 'TWO_PLUS_TWO' as SeatLayout, rowCount: '10', wheelchairSpace: '', rampOrLift: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm(f => ({ ...f, [k]: e.target.value }));
  const valid = form.plateNumber.trim() && form.brand.trim() && form.model.trim();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid || inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setError('');
    try {
      await partnerBusApi.createBus(organizationId, {
        plateNumber: form.plateNumber.trim(), brand: form.brand.trim(), model: form.model.trim(),
        year: Number(form.year), layout: form.layout, rowCount: Number(form.rowCount),
        wheelchairSpace: (form.wheelchairSpace || null) as 'YES' | 'NO' | null, rampOrLift: (form.rampOrLift || null) as 'YES' | 'NO' | null,
      });
      onDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kaydedilemedi');
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return (
    <Section title="Yeni otobüs">
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        <Field label="Plaka"><input className={inputClass} value={form.plateNumber} onChange={set('plateNumber')} maxLength={20} autoFocus /></Field>
        <Field label="Marka"><input className={inputClass} value={form.brand} onChange={set('brand')} maxLength={100} /></Field>
        <Field label="Model"><input className={inputClass} value={form.model} onChange={set('model')} maxLength={100} /></Field>
        <Field label="Yıl"><input className={inputClass} type="number" min={1980} max={2100} value={form.year} onChange={set('year')} /></Field>
        <Field label="Koltuk düzeni">
          <select className={inputClass} value={form.layout} onChange={set('layout')}>
            {(Object.keys(LAYOUT_LABEL) as SeatLayout[]).map(l => <option key={l} value={l}>{LAYOUT_LABEL[l]}</option>)}
          </select>
        </Field>
        <Field label="Sıra sayısı" hint="5 ile 20 arası">
          <input className={inputClass} type="number" min={5} max={20} value={form.rowCount} onChange={set('rowCount')} />
        </Field>
        {/* y2: what the company states for a wheelchair user; Waylo shows it as the company's statement */}
        <Field label="Tekerlekli sandalye yeri" hint="Müşteriye firmanın beyanı olarak gösterilir.">
          <select className={inputClass} value={form.wheelchairSpace} onChange={set('wheelchairSpace')}>
            {ACCESS_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </Field>
        <Field label="Rampa ya da lift">
          <select className={inputClass} value={form.rampOrLift} onChange={set('rampOrLift')}>
            {ACCESS_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </Field>
        {error && <p role="alert" className="sm:col-span-2 text-sm text-error">{error}</p>}
        <div className="sm:col-span-2 flex flex-wrap justify-end gap-2 border-t border-outline-variant pt-4">
          <Button type="button" variant="ghost" onClick={() => onDone(false)}>Vazgeç</Button>
          <Button type="submit" icon="check" disabled={saving} blocked={firstProblem([[form.plateNumber.trim(), 'Plakayı yazın.'], [form.brand.trim(), 'Markayı yazın.'], [form.model.trim(), 'Modeli yazın.']])}>{saving ? 'Kaydediliyor' : 'Otobüs ekle'}</Button>
        </div>
      </form>
    </Section>
  );
}

export default function BusesPage() {
  const { organizationId, loading: workspaceLoading } = usePartner();
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [buses, setBuses] = useState<BusUnit[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let alive = true;
    if (!organizationId) return;
    partnerBusApi.buses(organizationId)
      .then(res => { if (alive) { setBuses(res.data ?? []); setError(null); } })
      .catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Yüklenemedi'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [organizationId, version]);

  async function toggle(b: BusUnit) {
    if (!organizationId) return;
    try {
      await partnerBusApi.setBusActive(organizationId, b.id, !b.active);
      setVersion(v => v + 1);
    } catch (e) {
      toast.error(busErrorMessage(e, 'İşlem başarısız'));
    }
  }

  // y2: the two statements per bus, saved at once (the rest of the bus is sent unchanged)
  async function setAccess(b: BusUnit, key: 'wheelchairSpace' | 'rampOrLift', value: string) {
    if (!organizationId) return;
    try {
      await partnerBusApi.updateBus(organizationId, b.id, {
        plateNumber: b.plateNumber, brand: b.brand, model: b.model, year: b.year, layout: b.layout, rowCount: b.rowCount, active: b.active,
        wheelchairSpace: b.wheelchairSpace ?? null, rampOrLift: b.rampOrLift ?? null, [key]: (value || null) as 'YES' | 'NO' | null,
      });
      setVersion(v => v + 1);
    } catch (e) {
      toast.error(busErrorMessage(e, 'Kaydedilemedi'));
    }
  }

  if (workspaceLoading || loading) return <LoadingRows />;
  if (error) return <EmptyState icon="error" title="Yüklenemedi" description={error} />;

  return (
    <div className="space-y-space-lg">
      <PageHeader title="Otobüsler" subtitle="Filonuz ve belge durumu"
        actions={!showForm && <Button icon="add" onClick={() => setShowForm(true)}>Otobüs ekle</Button>} />
      {showForm && organizationId && (
        <BusForm organizationId={organizationId} onDone={saved => { setShowForm(false); if (saved) setVersion(v => v + 1); }} />
      )}
      {buses.length === 0 ? (
        !showForm && <EmptyState icon="directions_bus" title="Henüz otobüs yok" description="İlk otobüsünüzü ekleyin, sonra belgelerini yükleyin." />
      ) : (
        <div id="erisim" className="space-y-2">
        <p className="text-sm text-on-surface-variant">Erişilebilirlik: tekerlekli sandalye yeri ve rampa ya da asansör bilgisini her otobüs için aşağıdaki sütundan seçin. Waylo bunu firmanın beyanı olarak gösterir.</p>
        <DataTable<BusUnit>
          caption="Otobüsler"
          rows={buses}
          rowKey={b => b.id}
          columns={[
            {
              key: 'bus', header: 'Otobüs', primary: true,
              cell: b => (
                <div className="min-w-0">
                  <p className="font-semibold text-on-surface">
                    {b.plateNumber} <span className="font-normal text-on-surface-variant">{b.brand} {b.model} ({b.year})</span>
                  </p>
                  {b.missingDocuments.length > 0 && (
                    <p className="text-xs font-normal text-on-surface-variant">
                      Eksik veya süresi dolmuş: {b.missingDocuments.map(t => BUS_DOC_LABEL[t]).join(', ')}
                    </p>
                  )}
                </div>
              ),
            },
            { key: 'layout', header: 'Düzen', cell: b => <span className="text-sm">{LAYOUT_LABEL[b.layout]}, <span className="num">{b.seatCount}</span> koltuk</span> },
            {
              key: 'access', header: 'Erişilebilirlik',
              cell: b => (
                <span className="flex flex-col gap-1 text-xs">
                  <label className="flex flex-wrap items-center gap-x-2 gap-y-1">Tekerlekli sandalye yeri
                    <select className="min-h-11 max-w-full rounded border border-outline-variant bg-surface-container-lowest px-1" value={b.wheelchairSpace ?? ''} onChange={e => void setAccess(b, 'wheelchairSpace', e.target.value)}>
                      {ACCESS_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select></label>
                  <label className="flex flex-wrap items-center gap-x-2 gap-y-1">Rampa ya da lift
                    <select className="min-h-11 max-w-full rounded border border-outline-variant bg-surface-container-lowest px-1" value={b.rampOrLift ?? ''} onChange={e => void setAccess(b, 'rampOrLift', e.target.value)}>
                      {ACCESS_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select></label>
                </span>
              ),
            },
            {
              key: 'status', header: 'Durum',
              cell: b => (
                <StatusChip tone={!b.active ? 'neutral' : b.sellable ? 'success' : 'warning'}>
                  {!b.active ? 'Pasif' : b.sellable ? 'Satışa açık' : 'Belge eksik'}
                </StatusChip>
              ),
            },
          ]}
          actions={b => <Button variant="secondary" onClick={() => toggle(b)}>{b.active ? 'Pasife al' : 'Aktif et'}</Button>}
        />
        </div>
      )}
    </div>
  );
}
