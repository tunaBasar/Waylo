'use client';

import { DateField } from '@/components/calendar/DateField';

/** "Haftalik sefer planlari": weekly timetables the backend turns into trips every day. */
import { useEffect, useState } from 'react';
import { todayInIstanbul } from '@/lib/istanbul-time';
import { useSingleFlight } from '@/lib/use-single-flight';
import {
  busErrorMessage, formatClock, formatTripTime, partnerBusApi, scheduleClockErrors, scheduleOffsets, validateFares, weekdayLabel, WEEKDAYS,
  type BusUnit, type ScheduleClockStop, type Terminal, type TripFareInput, type TripSchedule, type Weekday,
} from '@/lib/bus';
import { useToast } from '@/components/Toast';
import { Button, DataTable, EmptyState, Field, Section, StatusChip, inputClass } from '@/components/partner/ui';
import { firstProblem } from '@/lib/form-gate';

const HORIZONS = [14, 30, 60, 90];
const emptyStop = (): ScheduleClockStop => ({ terminalId: '', arrival: '', arrivalNextDay: false, departure: '', departureNextDay: false });
const todayIso = () => todayInIstanbul();

function route(s: TripSchedule): string {
  return s.stops.map(x => x.city ?? '?').join(' > ');
}

function nextText(s: TripSchedule): string {
  const n = s.nextDepartures[0];
  if (!n) return 'Sonraki sefer yok';
  const t = formatTripTime(n); // dd.mm.yyyy HH:mm
  return `Sonraki: ${t.slice(0, 5)} ${t.slice(11)}`;
}

function ScheduleForm({ organizationId, buses, terminals, onDone }: {
  organizationId: string; buses: BusUnit[]; terminals: Terminal[]; onDone: (saved: boolean) => void;
}) {
  const toast = useToast();
  const flight = useSingleFlight();
  const [busId, setBusId] = useState(buses[0]?.id ?? '');
  const [code, setCode] = useState('');
  const [days, setDays] = useState<Weekday[]>([]);
  const [time, setTime] = useState('');
  const [stops, setStops] = useState<ScheduleClockStop[]>([emptyStop(), emptyStop()]);
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [validFrom, setValidFrom] = useState(todayIso());
  const [validTo, setValidTo] = useState('');
  const [horizon, setHorizon] = useState(30);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const pairs: [number, number][] = [];
  for (let i = 0; i < stops.length; i++) for (let j = i + 1; j < stops.length; j++) pairs.push([i, j]);
  const setStop = (i: number, patch: Partial<ScheduleClockStop>) => setStops(s => s.map((x, k) => (k === i ? { ...x, ...patch } : x)));
  const city = (id: string) => terminals.find(t => t.id === id)?.city ?? '?';
  const toggleDay = (d: Weekday) => setDays(x => (x.includes(d) ? x.filter(y => y !== d) : [...x, d]));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const offsets = scheduleOffsets(time, stops);
    if (!offsets) { setError('Durak saatlerini SS:dd biçiminde girin.'); return; }
    if (!clockOk) { setError('Saat sırasını kontrol edin: kırmızı işaretli saatler bir öncekinden erken.'); return; }
    const fares: TripFareInput[] = pairs
      .filter(([i, j]) => Number(prices[`${i}>${j}`]) > 0)
      .map(([i, j]) => ({ fromSeq: i, toSeq: j, price: Number(prices[`${i}>${j}`]) }));
    const problem = validateFares(stops.length, fares);
    if (problem) { setError(problem); return; }
    setError('');
    await flight('create-schedule', async () => {
      setSaving(true);
      try {
        const r = await partnerBusApi.createSchedule(organizationId, {
          busId, code: code.trim(), currency: 'TRY', weekdays: days, departureTime: time, validFrom,
          validTo: validTo || null, horizonDays: horizon, stops: offsets, fares,
        });
        toast.success(`Plan kaydedildi, ${r.data?.summary.created ?? 0} sefer oluşturuldu.`);
        onDone(true);
      } catch (err) {
        setError(busErrorMessage(err, 'Kaydedilemedi'));
      } finally {
        setSaving(false);
      }
    });
  }

  const stopsOk = stops.every((s, i) => s.terminalId && (i === 0 || (s.arrival && (s.departure || i === stops.length - 1))));
  const clockErrors = scheduleClockErrors(time, stops);
  const clockOk = clockErrors.every(c => !c.arrival && !c.departure);
  return (
    <Section title="Yeni plan">
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Otobüs">
            <select className={inputClass} value={busId} onChange={e => setBusId(e.target.value)}>
              {buses.map(b => <option key={b.id} value={b.id}>{b.plateNumber} ({b.seatCount} koltuk)</option>)}
            </select>
          </Field>
          <Field label="Plan kodu"><input className={inputClass} value={code} maxLength={40} onChange={e => setCode(e.target.value)} /></Field>
        </div>
        <div className="space-y-2">
          <p className="text-sm font-medium text-on-surface">Hangi günler</p>
          <div className="flex flex-wrap gap-3">
            {WEEKDAYS.map(d => (
              <label key={d.value} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-on-surface">
                <input type="checkbox" className="h-5 w-5 accent-primary" checked={days.includes(d.value)} onChange={() => toggleDay(d.value)} /> {d.label}
              </label>
            ))}
          </div>
        </div>
        <Field label="Kalkış saati"><input className={inputClass} type="time" value={time} onChange={e => setTime(e.target.value)} /></Field>
        <div className="space-y-2">
          <p className="text-sm font-medium text-on-surface">Duraklar (ertesi güne sarkan saatleri işaretleyin)</p>
          {stops.map((s, i) => (
            <div key={i} className="grid gap-2 sm:grid-cols-[1fr_auto_auto_auto] items-end">
              <Field label={`Durak ${i + 1}`}>
                <select className={inputClass} value={s.terminalId} onChange={e => setStop(i, { terminalId: e.target.value })}>
                  <option value="">Seçin</option>
                  {terminals.map(t => <option key={t.id} value={t.id}>{t.city} - {t.name}</option>)}
                </select>
              </Field>
              {i === 0 ? <p className="text-xs text-on-surface-variant sm:col-span-2">İlk durak: kalkış saati yukarıdaki saattir.</p> : (
                <>
                  <Field label="Varış">
                    <span className="flex items-center gap-2">
                      <input className={inputClass} type="time" aria-label="Varış" value={s.arrival}
                        onChange={e => setStop(i, { arrival: e.target.value, departure: s.departure || e.target.value, departureNextDay: s.departure ? s.departureNextDay : s.arrivalNextDay })} />
                      <label className="flex min-h-11 items-center gap-1 whitespace-nowrap text-xs"><input type="checkbox" aria-label="Varış ertesi gün" className="accent-primary" checked={s.arrivalNextDay}
                        onChange={e => setStop(i, { arrivalNextDay: e.target.checked, ...(s.departure === s.arrival ? { departureNextDay: e.target.checked } : {}) })} /> +1 gün</label>
                    </span>
                    {clockErrors[i]?.arrival && <p role="alert" className="mt-1 text-xs text-error">{clockErrors[i].arrival}</p>}
                  </Field>
                  {i < stops.length - 1 && (
                  <Field label="Kalkış">
                    <span className="flex items-center gap-2">
                      <input className={inputClass} type="time" aria-label="Kalkış" value={s.departure} onChange={e => setStop(i, { departure: e.target.value })} />
                      <label className="flex min-h-11 items-center gap-1 whitespace-nowrap text-xs"><input type="checkbox" aria-label="Kalkış ertesi gün" className="accent-primary" checked={s.departureNextDay}
                        onChange={e => setStop(i, { departureNextDay: e.target.checked })} /> +1 gün</label>
                    </span>
                    {clockErrors[i]?.departure && <p role="alert" className="mt-1 text-xs text-error">{clockErrors[i].departure}</p>}
                  </Field>
                  )}
                </>
              )}
              {stops.length > 2 && i > 0 && <Button type="button" variant="ghost" icon="delete"
                onClick={() => { setStops(x => x.filter((_, k) => k !== i)); setPrices({}); }}>Sil</Button>}
            </div>
          ))}
          {stops.length < 20 && <Button type="button" variant="ghost" icon="add"
            onClick={() => { setStops(x => [...x, emptyStop()]); setPrices({}); }}>Durak ekle</Button>}
        </div>
        <div className="space-y-2">
          <p className="text-sm font-medium text-on-surface">Fiyat tablosu (TRY). Tüm güzergah fiyatı zorunlu.</p>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {pairs.map(([i, j]) => (
              <Field key={`${i}>${j}`} label={`${city(stops[i].terminalId)} - ${city(stops[j].terminalId)}${i === 0 && j === stops.length - 1 ? ' (tüm güzergah)' : ''}`}>
                <input className={inputClass} type="number" min="0" step="0.01" value={prices[`${i}>${j}`] ?? ''}
                  onChange={e => setPrices(p => ({ ...p, [`${i}>${j}`]: e.target.value }))} />
              </Field>
            ))}
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Geçerli başlangıç"><DateField kind="filter" ariaLabel="Geçerli başlangıç" value={validFrom} onChange={setValidFrom} /></Field>
          <Field label="Geçerli bitiş (isteğe bağlı)"><DateField kind="filter" ariaLabel="Geçerli bitiş (isteğe bağlı)" value={validTo} onChange={setValidTo} min={validFrom || undefined} /></Field>
          <Field label="Kaç gün ileri">
            <select className={inputClass} value={horizon} onChange={e => setHorizon(Number(e.target.value))}>
              {HORIZONS.map(h => <option key={h} value={h}>{h} gün</option>)}
            </select>
          </Field>
        </div>
        {error && <p role="alert" className="text-sm text-error">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2 border-t border-outline-variant pt-4">
          <Button type="button" variant="ghost" onClick={() => onDone(false)}>Vazgeç</Button>
          <Button type="submit" icon="check" disabled={saving} blocked={firstProblem([[busId, 'Otobüs seçin.'], [code.trim(), 'Plan kodunu yazın.'], [time, 'Kalkış saatini girin.'], [days.length > 0, 'En az bir gün seçin.'], [validFrom, 'Başlangıç tarihini girin.'], [stopsOk, 'Her durağı seçin, ara duraklar için varış ve kalkış dakikasını, son durak için varış dakikasını yazın.']])}>
            {saving ? 'Kaydediliyor' : 'Planı oluştur'}
          </Button>
        </div>
      </form>
    </Section>
  );
}

export default function ScheduleSection({ organizationId, buses, terminals, canCreate, onChanged }: {
  organizationId: string; buses: BusUnit[]; terminals: Terminal[]; canCreate: boolean; onChanged: () => void;
}) {
  const toast = useToast();
  const flight = useSingleFlight();
  const [schedules, setSchedules] = useState<TripSchedule[] | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [version, setVersion] = useState(0);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    let alive = true;
    partnerBusApi.schedules(organizationId)
      .then(r => { if (alive) { setSchedules(r.data ?? []); setLoadError(''); } })
      .catch(e => { if (alive) setLoadError(busErrorMessage(e, 'Planlar yüklenemedi')); });
    return () => { alive = false; };
  }, [organizationId, version]);

  const reload = () => { setVersion(v => v + 1); onChanged(); };

  async function toggle(s: TripSchedule) {
    await flight(`toggle-${s.id}`, async () => {
      try {
        await partnerBusApi.setScheduleActive(organizationId, s.id, !s.active);
        reload();
      } catch (e) {
        toast.error(busErrorMessage(e, 'Güncellenemedi'));
      }
    });
  }

  async function applyNow() {
    await flight('apply-schedules', async () => {
      try {
        const r = await partnerBusApi.applySchedules(organizationId);
        toast.success(`${r.data?.created ?? 0} yeni sefer oluşturuldu.`);
        reload();
      } catch (e) {
        toast.error(busErrorMessage(e, 'Seferler oluşturulamadı'));
      }
    });
  }

  return (
    <section className="space-y-3" aria-labelledby="bus-schedules-title">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="bus-schedules-title" className="flex-1 text-lg font-semibold text-on-surface">Haftalık sefer planları</h2>
        {!showForm && schedules && schedules.length > 0 && <Button variant="secondary" icon="sync" onClick={applyNow}>Şimdi uygula</Button>}
        {!showForm && <Button icon="add" disabled={!canCreate} onClick={() => setShowForm(true)}>Plan ekle</Button>}
      </div>
      {showForm && (
        <ScheduleForm organizationId={organizationId} buses={buses} terminals={terminals}
          onDone={saved => { setShowForm(false); if (saved) reload(); }} />
      )}
      {loadError && <p role="alert" className="text-sm text-error">{loadError}</p>}
      {schedules && (schedules.length > 0 || !showForm) && (
        <DataTable<TripSchedule>
          caption="Haftalık sefer planları"
          rows={schedules}
          rowKey={s => s.id}
          empty={<EmptyState bare icon="event_repeat" title="Henüz plan yok. Plan ekleyin, seferler her gün otomatik açılsın." />}
          columns={[
            {
              key: 'plan', header: 'Plan', primary: true,
              cell: s => (
                <div className="min-w-0">
                  <p className="font-semibold text-on-surface">{s.code}: {weekdayLabel(s.weekdays)} {formatClock(`T${s.departureTime}`)}</p>
                  <p className="text-xs font-normal text-on-surface-variant">{route(s)} ({s.generatedCount} sefer oluşturuldu)</p>
                </div>
              ),
            },
            { key: 'next', header: 'Sonraki sefer', cell: s => <span className="num text-sm text-on-surface-variant">{nextText(s)}</span> },
            { key: 'status', header: 'Durum', cell: s => <StatusChip tone={s.active ? 'success' : 'neutral'}>{s.active ? 'Aktif' : 'Pasif'}</StatusChip> },
          ]}
          actions={s => <Button variant="secondary" onClick={() => toggle(s)}>{s.active ? 'Pasife al' : 'Aktif et'}</Button>}
        />
      )}
    </section>
  );
}
