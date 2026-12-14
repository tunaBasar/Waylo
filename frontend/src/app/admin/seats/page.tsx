'use client';

import { useEffect, useState } from 'react';
import { useToast } from '@/components/Toast';
import { SEAT_TYPES, adminApi, type SeatType } from '@/lib/admin';
import type { Flight } from '@/lib/types';
import { formatDate } from '@/lib/utils';
import { FLIGHT_MAX_PAGE_SIZE, filterFlightsByNumber, flightPickerHint } from '@/lib/flight-paging';
import { Button, Field, PageHeader, Section, focusRing, inputClass } from '@/components/panel';

export default function AdminSeatsPage() {
  const toast = useToast();
  const [flights, setFlights] = useState<Flight[]>([]);
  const [flightTotal, setFlightTotal] = useState(0);
  const [flightsError, setFlightsError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [flightNumber, setFlightNumber] = useState('');
  const [flightFilter, setFlightFilter] = useState('');
  const [seatType, setSeatType] = useState<SeatType>('ECONOMY');
  const [price, setPrice] = useState('');
  const [fromRow, setFromRow] = useState('1');
  const [toRow, setToRow] = useState('10');
  const [letters, setLetters] = useState('ABCDEF');
  const [saving, setSaving] = useState(false);
  const [available, setAvailable] = useState<number | null>(null);

  // The server filters by flight number (a page holds at most 200 of ~500 upcoming flights), debounced while typing.
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      adminApi.flights({ upcoming: true, size: FLIGHT_MAX_PAGE_SIZE, flightNumber: flightFilter })
        .then(r => { if (!cancelled) { setFlights(r.data); setFlightTotal(r.total); setFlightsError(null); } })
        .catch(e => { if (!cancelled) setFlightsError(e instanceof Error ? e.message : 'Uçuşlar yüklenemedi'); });
    }, flightFilter ? 300 : 0);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [flightFilter, reloadKey]);

  const pickerFlights = filterFlightsByNumber(flights, flightFilter);
  const pickerHint = flightPickerHint(flightTotal, flights.length);

  const rows = Number(toRow) - Number(fromRow) + 1;
  const cleanLetters = letters.toUpperCase().replace(/[^A-Z]/g, '');
  const valid = !!flightNumber && Number(price) >= 0.01 && Number(fromRow) >= 1 && Number(toRow) <= 999 && rows >= 1 && cleanLetters.length > 0;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid || saving) return;
    setSaving(true);
    try {
      const res = await adminApi.createSeatsBulk({ flightNumber, seatType, price: Number(price), fromRow: Number(fromRow), toRow: Number(toRow), letters: cleanLetters });
      toast.success(`${res.data.created} koltuk oluşturuldu`);
      setAvailable((await adminApi.availableSeatCount(flightNumber)).data);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Koltuklar oluşturulamadı');
    } finally { setSaving(false); }
  }

  return (
    <div className="space-y-space-md">
      <PageHeader title="Koltuklar" subtitle="Bir uçuş için toplu koltuk oluşturun." />
      <Section id="seats-bulk" title="Toplu koltuk oluştur">
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Uçuş no ara" hint={pickerHint ?? undefined}>
            <input className={inputClass} value={flightFilter} onChange={e => setFlightFilter(e.target.value)} placeholder="Örnek: WD1" />
          </Field>
          <Field label="Uçuş" error={flightsError}>
            <select className={inputClass} value={flightNumber} onChange={e => { setFlightNumber(e.target.value); setAvailable(null); }}>
              <option value="">{flightFilter && pickerFlights.length === 0 && !flightsError ? 'Eşleşen yaklaşan uçuş yok' : 'Uçuş seçin'}</option>
              {pickerFlights.map(f => <option key={f.id} value={f.flightNumber}>{f.flightNumber} {f.departureAirportCode}-{f.arrivalAirportCode} {formatDate(f.departureTime)}</option>)}
            </select>
            {flightsError && <button type="button" className={`mt-1 inline-flex min-h-11 items-center rounded px-1 text-xs font-medium text-primary underline hover:no-underline active:opacity-80 ${focusRing}`} onClick={() => setReloadKey(k => k + 1)}>Tekrar dene</button>}
          </Field>
          <Field label="Koltuk tipi">
            <select className={inputClass} value={seatType} onChange={e => setSeatType(e.target.value as SeatType)}>
              {SEAT_TYPES.map(t => <option key={t}>{t}</option>)}
            </select>
          </Field>
          <Field label="Fiyat"><input type="number" min={0.01} step="0.01" className={inputClass} value={price} onChange={e => setPrice(e.target.value)} /></Field>
          <Field label="Başlangıç sırası"><input type="number" min={1} max={999} className={inputClass} value={fromRow} onChange={e => setFromRow(e.target.value)} /></Field>
          <Field label="Bitiş sırası" error={rows < 1 ? 'Bitiş, başlangıçtan küçük olamaz' : null}>
            <input type="number" min={1} max={999} className={inputClass} value={toRow} onChange={e => setToRow(e.target.value)} />
          </Field>
          <Field label="Harfler" hint={valid ? `${rows * cleanLetters.length} koltuk oluşturulacak` : undefined}>
            <input className={inputClass} value={letters} onChange={e => setLetters(e.target.value)} />
          </Field>
          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-outline-variant pt-4 sm:col-span-2 lg:col-span-3">
            {available !== null && <p role="status" className="mr-auto text-sm text-on-surface-variant">{flightNumber} için müsait koltuk sayısı: <span className="tabular-nums">{available}</span></p>}
            <Button type="submit" icon="add" disabled={!valid || saving}>{saving ? 'Oluşturuluyor' : 'Koltukları oluştur'}</Button>
          </div>
        </form>
      </Section>
    </div>
  );
}