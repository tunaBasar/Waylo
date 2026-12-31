'use client';

/** Trips (seferler): stops with times and a fare table per (from stop, to stop) pair. */
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePartner } from '@/lib/partner-context';
import {
  busErrorMessage, partnerBusApi, formatTripTime, formatMoney, tripBadge, validateFares, sortTripsForPartner, istanbulNowLocal,
  stopClockWithDay, defaultTripRange, filterTripsByRange, groupTripsByDay, formatTripDay,
  type BusUnit, type Terminal, type Trip, type TripFareInput,
} from '@/lib/bus';
import { useToast } from '@/components/Toast';
import { DateField } from '@/components/calendar/DateField';
import ScheduleSection from './ScheduleSection';
import { Button, DataTable, EmptyState, Field, LoadingRows, PageHeader, Section, StatusChip, focusRing, inputClass } from '@/components/partner/ui';
import { cn } from '@/lib/utils';

interface StopDraft { terminalId: string; arrivalAt: string; departureAt: string }
const emptyStop = (): StopDraft => ({ terminalId: '', arrivalAt: '', departureAt: '' });
const withSeconds = (v: string) => (v.length === 16 ? v + ':00' : v);

function TripForm({ organizationId, buses, terminals, onDone }: {
  organizationId: string; buses: BusUnit[]; terminals: Terminal[]; onDone: (saved: boolean) => void;
}) {
  const [busId, setBusId] = useState(buses[0]?.id ?? '');
  const [code, setCode] = useState('');
  const [stops, setStops] = useState<StopDraft[]>([emptyStop(), emptyStop()]);
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);

  const pairs: [number, number][] = [];
  for (let i = 0; i < stops.length; i++) for (let j = i + 1; j < stops.length; j++) pairs.push([i, j]);
  const setStop = (i: number, patch: Partial<StopDraft>) => setStops(s => s.map((x, k) => (k === i ? { ...x, ...patch } : x)));
  const city = (id: string) => terminals.find(t => t.id === id)?.city ?? `Durak ${id ? '?' : '-'}`;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (inFlight.current) return;
    const fares: TripFareInput[] = pairs
      .filter(([i, j]) => Number(prices[`${i}>${j}`]) > 0)
      .map(([i, j]) => ({ fromSeq: i, toSeq: j, price: Number(prices[`${i}>${j}`]) }));
    const problem = validateFares(stops.length, fares);
    if (problem) { setError(problem); return; }
    inFlight.current = true;
    setSaving(true);
    setError('');
    try {
      await partnerBusApi.createTrip(organizationId, {
        busId, code: code.trim(), currency: 'TRY', fares,
        stops: stops.map(s => ({ terminalId: s.terminalId, arrivalAt: withSeconds(s.arrivalAt), departureAt: withSeconds(s.departureAt) })),
      });
      onDone(true);
    } catch (err) {
      setError(busErrorMessage(err, 'Kaydedilemedi'));
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  const stopsOk = stops.every(s => s.terminalId && s.arrivalAt && s.departureAt);
  return (
    <Section title="Yeni sefer">
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Otobüs">
            <select className={inputClass} value={busId} onChange={e => setBusId(e.target.value)}>
              {buses.map(b => <option key={b.id} value={b.id}>{b.plateNumber} ({b.seatCount} koltuk)</option>)}
            </select>
          </Field>
          <Field label="Sefer kodu"><input className={inputClass} value={code} maxLength={40} onChange={e => setCode(e.target.value)} /></Field>
        </div>
        <div className="space-y-2">
          <p className="text-sm font-medium text-on-surface">Duraklar (ilk durak kalkış, son durak varış)</p>
          {stops.map((s, i) => (
            <div key={i} className="grid gap-2 sm:grid-cols-[1fr_1fr_1fr_auto] items-end">
              <Field label={`Durak ${i + 1}`}>
                <select className={inputClass} value={s.terminalId} onChange={e => setStop(i, { terminalId: e.target.value })}>
                  <option value="">Seçin</option>
                  {terminals.map(t => <option key={t.id} value={t.id}>{t.city} - {t.name}</option>)}
                </select>
              </Field>
              <Field label="Varış"><input className={inputClass} type="datetime-local" value={s.arrivalAt}
                onChange={e => setStop(i, { arrivalAt: e.target.value, departureAt: s.departureAt || e.target.value })} /></Field>
              <Field label="Kalkış"><input className={inputClass} type="datetime-local" value={s.departureAt}
                onChange={e => setStop(i, { departureAt: e.target.value })} /></Field>
              {stops.length > 2 && <Button type="button" variant="ghost" icon="delete"
                onClick={() => { setStops(x => x.filter((_, k) => k !== i)); setPrices({}); }}>Sil</Button>}
            </div>
          ))}
          {stops.length < 20 && <Button type="button" variant="ghost" icon="add"
            onClick={() => { setStops(x => [...x, emptyStop()]); setPrices({}); }}>Durak ekle</Button>}
        </div>
        <div className="space-y-2">
          <p className="text-sm font-medium text-on-surface">Fiyat tablosu (TRY). Tüm güzergah fiyatı zorunlu, boş bırakılan ikili satılmaz.</p>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {pairs.map(([i, j]) => (
              <Field key={`${i}>${j}`} label={`${city(stops[i].terminalId)} - ${city(stops[j].terminalId)}${i === 0 && j === stops.length - 1 ? ' (tüm güzergah)' : ''}`}>
                <input className={inputClass} type="number" min="0" step="0.01" value={prices[`${i}>${j}`] ?? ''}
                  onChange={e => setPrices(p => ({ ...p, [`${i}>${j}`]: e.target.value }))} />
              </Field>
            ))}
          </div>
        </div>
        {error && <p role="alert" className="text-sm text-error">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2 border-t border-outline-variant pt-4">
          <Button type="button" variant="ghost" onClick={() => onDone(false)}>Vazgeç</Button>
          <Button type="submit" icon="check" disabled={saving || !busId || !code.trim() || !stopsOk}>{saving ? 'Kaydediliyor' : 'Seferi oluştur'}</Button>
        </div>
      </form>
    </Section>
  );
}

export default function TripsPage() {
  const { organizationId, loading: workspaceLoading } = usePartner();
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [buses, setBuses] = useState<BusUnit[]>([]);
  const [terminals, setTerminals] = useState<Terminal[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [version, setVersion] = useState(0);
  const [cancelling, setCancelling] = useState<{ id: string; reason: string } | null>(null);
  const [rangeFrom, setRangeFrom] = useState(() => defaultTripRange(istanbulNowLocal()).from);
  const [rangeTo, setRangeTo] = useState(() => defaultTripRange(istanbulNowLocal()).to);
  // Sellability for the trip badge: company status plus every bus (inactive ones too, a trip may still point at one).
  const [companySellable, setCompanySellable] = useState<boolean | null>(null);
  const [busSellable, setBusSellable] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let alive = true;
    if (!organizationId) return;
    Promise.all([partnerBusApi.trips(organizationId), partnerBusApi.buses(organizationId), partnerBusApi.terminals(organizationId)])
      .then(([t, b, term]) => {
        if (!alive) return;
        setTrips(sortTripsForPartner(t.data ?? [], istanbulNowLocal()));
        setBuses((b.data ?? []).filter(x => x.active));
        setBusSellable(Object.fromEntries((b.data ?? []).map(x => [x.id, x.sellable && x.active])));
        setTerminals(term.data ?? []);
        setError(null);
      })
      .catch(e => { if (alive) setError(busErrorMessage(e, 'Yüklenemedi')); })
      .finally(() => { if (alive) setLoading(false); });
    partnerBusApi.status(organizationId)
      .then(r => { if (alive) setCompanySellable(r.data?.sellable ?? null); })
      .catch(() => { if (alive) setCompanySellable(null); });
    return () => { alive = false; };
  }, [organizationId, version]);

  async function cancel(t: Trip, reasonForDialog?: string) {
    if (!organizationId) return;
    // BUS-COMPLIANCE section 5.4: a trip with sold tickets needs a reason; every ticket is refunded in full.
    // Trips without passengers use the same dialog (contract 4.9), the reason is optional there.
    if (reasonForDialog === undefined) { setCancelling({ id: t.id, reason: '' }); return; }
    try {
      await partnerBusApi.cancelTrip(organizationId, t.id, reasonForDialog || undefined);
      setCancelling(null);
      setVersion(v => v + 1);
    } catch (e) {
      toast.error(busErrorMessage(e, 'İptal edilemedi'));
    }
  }

  if (workspaceLoading || loading) return <LoadingRows />;
  if (error) return <EmptyState icon="error" title="Yüklenemedi" description={error} />;
  const canCreate = buses.length > 0 && terminals.length >= 2;
  const defaults = defaultTripRange(istanbulNowLocal());
  const groups = groupTripsByDay(filterTripsByRange(trips, rangeFrom, rangeTo));

  return (
    <div className="space-y-space-lg">
      <PageHeader title="Seferler" subtitle="Güzergah, saatler ve fiyat tablosu"
        actions={!showForm && <Button icon="add" disabled={!canCreate} onClick={() => setShowForm(true)}>Sefer ekle</Button>} />
      {!canCreate && <p className="text-sm text-on-surface-variant">Sefer eklemek için önce aktif bir otobüs ekleyin. Duraklar platform tarafından tanımlanır.</p>}
      {organizationId && (
        <ScheduleSection organizationId={organizationId} buses={buses} terminals={terminals} canCreate={canCreate}
          onChanged={() => setVersion(v => v + 1)} />
      )}
      {showForm && organizationId && (
        <TripForm organizationId={organizationId} buses={buses} terminals={terminals}
          onDone={saved => { setShowForm(false); if (saved) setVersion(v => v + 1); }} />
      )}
      {trips.length === 0 ? (
        !showForm && <EmptyState icon="route" title="Henüz sefer yok" description="İlk seferinizi oluşturun." />
      ) : (
        <div className="space-y-space-md">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Başlangıç"><DateField kind="filter" ariaLabel="Sefer başlangıç tarihi" value={rangeFrom} max={rangeTo || undefined} onChange={setRangeFrom} /></Field>
          <Field label="Bitiş"><DateField kind="filter" ariaLabel="Sefer bitiş tarihi" value={rangeTo} min={rangeFrom || undefined} onChange={setRangeTo} /></Field>
          <Button variant="ghost" onClick={() => { setRangeFrom(defaults.from); setRangeTo(defaults.to); }}>Sonraki 14 gün</Button>
        </div>
        {groups.length === 0 && <p className="text-sm text-on-surface-variant">Seçilen tarih aralığında sefer yok.</p>}
        {groups.map(g => (
        <section key={g.day} aria-labelledby={`trip-day-${g.day}`} className="space-y-space-sm">
        <h2 id={`trip-day-${g.day}`} className="text-base font-semibold text-on-surface">{formatTripDay(g.day)}</h2>
        <DataTable<Trip>
          caption={`Seferler ${formatTripDay(g.day)}`}
          rows={g.trips}
          rowKey={t => t.id}
          columns={[
            {
              key: 'trip', header: 'Sefer', primary: true,
              cell: t => (
                <div className="min-w-0 space-y-1">
                  <p className="font-semibold text-on-surface">
                    {t.code}: {t.stops[0]?.city} - {t.stops[t.stops.length - 1]?.city}
                    <span className="num block text-sm font-normal text-on-surface-variant">{formatTripTime(t.stops[0]?.departureAt)}</span>
                  </p>
                  {t.scheduleId && <p className="text-xs font-normal text-on-surface-variant">Plan: {t.code}</p>}
                  <p className="text-xs font-normal text-on-surface-variant">
                    {t.stops.map(s => `${s.city} ${stopClockWithDay(s.departureAt, t.stops[0]?.departureAt)}`).join(' > ')}
                  </p>
                  <p className="text-xs font-normal text-on-surface-variant">
                    {t.fares.map(f => `${t.stops[f.fromSeq]?.city}-${t.stops[f.toSeq]?.city}: ${formatMoney(f.price, t.currency)}`).join(', ')}
                  </p>
                  {cancelling?.id === t.id && (
                    <div className="space-y-2 rounded-lg bg-error-container/40 p-3 font-normal">
                      <p className="text-xs text-on-surface">
                        {t.soldSeats > 0
                          ? `Bu seferde ${t.soldSeats} satılmış koltuk var. İptalde tüm biletlerin ücreti yolculara tam olarak iade edilir ve yolculara bildirim gider.`
                          : `${t.code} seferi iptal edilsin mi? Bu seferde satılmış bilet yok.`}
                      </p>
                      <input className={inputClass} value={cancelling.reason} maxLength={500}
                        placeholder={t.soldSeats > 0 ? 'İptal nedeni (ör. araç arızası)' : 'İptal nedeni (isteğe bağlı)'}
                        aria-label="İptal nedeni" onChange={e => setCancelling({ id: t.id, reason: e.target.value })} />
                      {t.soldSeats > 0 && <p className="text-xs text-on-surface-variant">Bu açıklama yolculara gönderilir.</p>}
                      <div className="flex flex-wrap gap-2">
                        <Button variant="danger" icon="cancel" disabled={t.soldSeats > 0 && !cancelling.reason.trim()}
                          onClick={() => cancel(t, cancelling.reason.trim())}>{t.soldSeats > 0 ? 'Seferi iptal et ve iade et' : 'Seferi iptal et'}</Button>
                        <Button variant="ghost" onClick={() => setCancelling(null)}>Vazgeç</Button>
                      </div>
                    </div>
                  )}
                </div>
              ),
            },
            { key: 'seats', header: 'Doluluk', numeric: true, cell: t => <span className="num text-sm">{t.soldSeats}/{t.seatCount} koltuk dolu</span> },
            {
              key: 'status', header: 'Durum',
              cell: t => {
                const badge = tripBadge(t.status, companySellable, busSellable[t.busId] ?? null);
                return (
                  <span className="inline-flex flex-col items-end gap-1 md:items-start">
                    <StatusChip tone={badge.tone}>{badge.label}</StatusChip>
                    {badge.hint && <span className="text-xs text-on-surface-variant">{badge.hint}</span>}
                  </span>
                );
              },
            },
          ]}
          actions={t => (
            <>
              <Link href={`/partner/bus/manifest?trip=${encodeURIComponent(t.id)}`}
                className={cn('inline-flex min-h-11 items-center rounded-full border border-outline-variant px-4 text-sm font-semibold text-primary transition-colors hover:bg-surface-container-low active:bg-surface-container', focusRing)}>
                Yolcu listesi
              </Link>
              {t.status === 'PUBLISHED' && <Link href={`/partner/bus/seat-plan?trip=${encodeURIComponent(t.id)}`} className={cn('inline-flex min-h-11 items-center rounded-full border border-outline-variant px-4 text-sm font-semibold text-primary transition-colors hover:bg-surface-container-low active:bg-surface-container', focusRing)}>Koltuk planı</Link>}
              {t.status === 'PUBLISHED' && <Button variant="ghost" icon="cancel" onClick={() => cancel(t)}>İptal et</Button>}
            </>
          )}
        />
        </section>
        ))}
        </div>
      )}
    </div>
  );
}
