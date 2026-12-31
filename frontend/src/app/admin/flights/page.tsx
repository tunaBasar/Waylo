'use client';

import { DateField } from '@/components/calendar/DateField';

import { useCallback, useEffect, useState } from 'react';
import { useToast } from '@/components/Toast';
import { adminApi, type FlightRequest } from '@/lib/admin';
import type { Flight } from '@/lib/types';
import { FLIGHT_PAGE_SIZE, flightDateRangeProblem, flightPagingText, hasNextFlightPage } from '@/lib/flight-paging';
import { formatDate } from '@/lib/utils';
import { Button, DataTable, EmptyState, Field, LoadingRows, PageHeader, Section, StatusChip, Toolbar, inputClass } from '@/components/panel';

const EMPTY = { flightNumber: '', departureAirportCode: '', arrivalAirportCode: '', airline: '', departureTime: '', arrivalTime: '' };
type Form = typeof EMPTY;

/** <input type="datetime-local"> value for an ISO instant, in the browser's timezone. */
function toLocalInput(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function AdminFlightsPage() {
  const toast = useToast();
  const [flights, setFlights] = useState<Flight[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [showAll, setShowAll] = useState(false);
  // Typed search text; `filters` is what the server is asked for (search runs on submit, not per keystroke).
  const [numberInput, setNumberInput] = useState('');
  const [fromInput, setFromInput] = useState('');
  const [toInput, setToInput] = useState('');
  const [filters, setFilters] = useState({ flightNumber: '', from: '', to: '' });
  const rangeProblem = flightDateRangeProblem(fromInput, toInput);
  const filtered = !!(filters.flightNumber || filters.from || filters.to);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const [form, setForm] = useState<Form>(EMPTY);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await adminApi.flights({ page, size: FLIGHT_PAGE_SIZE, upcoming: !showAll, ...filters });
      setFlights(r.data); setTotal(r.total); setError(null);
    }
    catch (e) { setError(e instanceof Error ? e.message : 'Uçuşlar yüklenemedi'); }
    finally { setLoading(false); }
  }, [page, showAll, filters]);
  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => { if (!cancelled) return load(); });
    return () => { cancelled = true; };
  }, [load]);

  function applyFilters(e: React.FormEvent) {
    e.preventDefault();
    if (rangeProblem) return;
    setFilters({ flightNumber: numberInput.trim(), from: fromInput, to: toInput });
    setPage(0); setLoading(true);
  }

  function clearFilters() {
    setNumberInput(''); setFromInput(''); setToInput('');
    setFilters({ flightNumber: '', from: '', to: '' });
    setPage(0); setLoading(true);
  }

  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm(f => ({ ...f, [k]: e.target.value }));
  const iata = (v: string) => /^[A-Za-z]{3}$/.test(v.trim());
  const timesOk = !!form.departureTime && !!form.arrivalTime && new Date(form.arrivalTime) > new Date(form.departureTime);
  const valid = !!form.flightNumber.trim() && !!form.airline.trim() && iata(form.departureAirportCode) && iata(form.arrivalAirportCode) && timesOk;

  function edit(f: Flight) {
    setEditing(f.id);
    setForm({ flightNumber: f.flightNumber, departureAirportCode: f.departureAirportCode, arrivalAirportCode: f.arrivalAirportCode,
      airline: f.airline, departureTime: toLocalInput(f.departureTime), arrivalTime: toLocalInput(f.arrivalTime) });
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!valid || saving || !editing) return;
    setSaving(true);
    const body: FlightRequest = {
      flightNumber: form.flightNumber.trim().toUpperCase(),
      departureAirportCode: form.departureAirportCode.trim().toUpperCase(),
      arrivalAirportCode: form.arrivalAirportCode.trim().toUpperCase(),
      airline: form.airline.trim(),
      departureTime: new Date(form.departureTime).toISOString(),
      arrivalTime: new Date(form.arrivalTime).toISOString(),
    };
    try {
      if (editing === 'new') await adminApi.createFlight(body);
      else await adminApi.updateFlight(editing, body);
      toast.success('Uçuş kaydedildi');
      setEditing(null);
      await load();
    } catch (err) { toast.error(err instanceof Error ? err.message : 'Kaydedilemedi'); }
    finally { setSaving(false); }
  }

  async function cancel(f: Flight) {
    if (!window.confirm(`${f.flightNumber} iptal edilsin mi?`)) return;
    try { await adminApi.cancelFlight(f.id); toast.success('Uçuş iptal edildi'); await load(); }
    catch (err) { toast.error(err instanceof Error ? err.message : 'İptal edilemedi'); }
  }

  async function remove(f: Flight) {
    if (!window.confirm(`${f.flightNumber} silinsin mi?`)) return;
    try { await adminApi.deleteFlight(f.id); toast.success('Uçuş silindi'); await load(); }
    catch (err) { toast.error(err instanceof Error ? err.message : 'Silinemedi'); }
  }

  return (
    <div className="space-y-space-md">
      <PageHeader title="Uçuşlar" subtitle={flightPagingText(total, page, FLIGHT_PAGE_SIZE, flights.length)}
        actions={<Button icon="add" onClick={() => { setEditing('new'); setForm(EMPTY); }}>Yeni uçuş</Button>} />
      {editing && (
        <Section id="flight-form" title={editing === 'new' ? 'Yeni uçuş' : 'Uçuşu düzenle'}>
          <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
            <Field label="Uçuş no"><input className={inputClass} maxLength={10} value={form.flightNumber} onChange={set('flightNumber')} /></Field>
            <Field label="Havayolu"><input className={inputClass} maxLength={100} value={form.airline} onChange={set('airline')} /></Field>
            <Field label="Kalkış (IATA)"><input className={inputClass} maxLength={3} value={form.departureAirportCode} onChange={set('departureAirportCode')} /></Field>
            <Field label="Varış (IATA)"><input className={inputClass} maxLength={3} value={form.arrivalAirportCode} onChange={set('arrivalAirportCode')} /></Field>
            <Field label="Kalkış zamanı"><input type="datetime-local" className={inputClass} value={form.departureTime} onChange={set('departureTime')} /></Field>
            <Field label="Varış zamanı" error={form.arrivalTime && !timesOk ? 'Varış, kalkıştan sonra olmalı' : null}>
              <input type="datetime-local" className={inputClass} value={form.arrivalTime} onChange={set('arrivalTime')} />
            </Field>
            <div className="flex flex-wrap justify-end gap-2 border-t border-outline-variant pt-4 sm:col-span-2">
              <Button type="button" variant="ghost" onClick={() => setEditing(null)}>Vazgeç</Button>
              <Button type="submit" icon="check" disabled={!valid || saving}>{saving ? 'Kaydediliyor' : 'Kaydet'}</Button>
            </div>
          </form>
        </Section>
      )}
      <form onSubmit={applyFilters} data-testid="flight-filters">
        <Toolbar>
          <Field label="Uçuş no"><input className={inputClass} value={numberInput} onChange={e => setNumberInput(e.target.value)} placeholder="Örnek: WD1" maxLength={10} /></Field>
          <Field label="Kalkış tarihi (başlangıç)"><DateField kind="filter" ariaLabel="Kalkış tarihi (başlangıç)" value={fromInput} onChange={setFromInput} /></Field>
          <Field label="Kalkış tarihi (bitiş)" error={rangeProblem}><DateField kind="filter" ariaLabel="Kalkış tarihi (bitiş)" value={toInput} onChange={setToInput} /></Field>
          <Button type="submit" icon="search" disabled={!!rangeProblem}>Ara</Button>
          {filtered && <Button type="button" variant="ghost" onClick={clearFilters}>Temizle</Button>}
          <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-on-surface-variant">
            <input type="checkbox" className="h-5 w-5 accent-primary" checked={showAll} onChange={e => { setShowAll(e.target.checked); setPage(0); setLoading(true); }} />
            Geçmiş ve iptal edilenleri de göster
          </label>
        </Toolbar>
      </form>
      {loading ? <LoadingRows /> : error ? <EmptyState icon="error" title="Yüklenemedi" description={error}
          action={<Button variant="secondary" icon="refresh" onClick={() => { setLoading(true); void load(); }}>Tekrar dene</Button>} />
        : flights.length === 0 ? <EmptyState icon="flight" title={filtered ? 'Aramaya uyan uçuş yok' : 'Uçuş yok'}
          description={!showAll ? 'Yalnızca yaklaşan uçuşlar listeleniyor. Geçmiş ve iptal edilenler için yukarıdaki seçeneği açın.' : undefined} />
        : (
          <div className="space-y-3">
            <DataTable<Flight>
              caption="Uçuşlar"
              rows={flights}
              rowKey={f => f.id}
              columns={[
                {
                  key: 'flight', header: 'Uçuş', primary: true,
                  cell: f => <span>{f.flightNumber} <span className="font-normal text-on-surface-variant">{f.airline}</span></span>,
                },
                { key: 'route', header: 'Güzergâh', cell: f => `${f.departureAirportCode} → ${f.arrivalAirportCode}` },
                { key: 'time', header: 'Zaman', cell: f => <span className="text-xs">{formatDate(f.departureTime)} - {formatDate(f.arrivalTime)}</span> },
                {
                  key: 'status', header: 'Durum',
                  cell: f => <StatusChip tone={f.status === 'SCHEDULED' ? 'success' : 'error'}>{f.status === 'SCHEDULED' ? 'Planlandı' : 'İptal'}</StatusChip>,
                },
              ]}
              actions={f => (
                <>
                  <Button variant="ghost" icon="edit" onClick={() => edit(f)}>Düzenle</Button>
                  {f.status === 'SCHEDULED' && <Button variant="ghost" icon="block" onClick={() => void cancel(f)}>İptal et</Button>}
                  <Button variant="danger" icon="delete" onClick={() => void remove(f)}>Sil</Button>
                </>
              )}
            />
            <div className="flex items-center justify-between">
              <Button variant="secondary" disabled={page === 0} onClick={() => { setPage(p => p - 1); setLoading(true); }}>Önceki</Button>
              <span className="text-xs text-on-surface-variant">Sayfa {page + 1} / {Math.max(1, Math.ceil(total / FLIGHT_PAGE_SIZE))}</span>
              <Button variant="secondary" disabled={!hasNextFlightPage(total, page, FLIGHT_PAGE_SIZE)} onClick={() => { setPage(p => p + 1); setLoading(true); }}>Sonraki</Button>
            </div>
          </div>
        )}
    </div>
  );
}