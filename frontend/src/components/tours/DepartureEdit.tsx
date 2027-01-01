'use client';

/** Inline form on a departure row: price, minimum and capacity; date and time only while no place is taken. */
import { useState } from 'react';
import { Button, Field, inputClass } from '@/components/panel';
import { partnerTourApi, tourErrorText, type TourDeparture } from '@/lib/tours';
import {
  DEPARTURE_DATE_LOCKED, DEPARTURE_EDIT_NOTE, departureEditBody, departureEditErrors, takenPlaces, type DepartureEditForm,
} from '@/lib/tour-departure-edit';

const s = (v: number | null | undefined) => (v == null ? '' : String(v));

export function DepartureEdit({ orgId, tourId, d, onDone }: { orgId: string; tourId: string; d: TourDeparture; onDone: (saved: boolean) => void }) {
  const taken = takenPlaces(d);
  const [f, setF] = useState<DepartureEditForm>({
    date: d.date, time: d.time.slice(0, 5), capacity: String(d.capacity), minPeople: s(d.minPeople), priceAdult: s(d.priceAdult), priceChild: s(d.priceChild),
  });
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const errors = departureEditErrors(f, taken);
  const shown = tried ? errors : {};
  const set = (k: keyof DepartureEditForm) => (e: React.ChangeEvent<HTMLInputElement>) => setF(x => ({ ...x, [k]: e.target.value }));

  async function save() {
    setTried(true);
    if (Object.keys(errors).length > 0) return;
    setBusy(true);
    setError(null);
    try {
      await partnerTourApi.updateDeparture(orgId, tourId, d.id, departureEditBody(f, taken) as Partial<TourDeparture>);
      onDone(true);
    } catch (e) {
      setError(tourErrorText(e, 'Kalkış kaydedilemedi.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 rounded-xl bg-surface-container-low p-3" data-testid="departure-edit">
      <p className="text-sm text-on-surface">{DEPARTURE_EDIT_NOTE}</p>
      {taken > 0 && <p className="text-sm text-on-surface-variant">{DEPARTURE_DATE_LOCKED}</p>}
      <div className="grid gap-3 sm:grid-cols-3">
        {taken === 0 && <>
          <Field label="Tarih"><input type="date" className={inputClass} value={f.date} onChange={set('date')} /></Field>
          <Field label="Saat"><input type="time" className={inputClass} value={f.time} onChange={set('time')} /></Field>
        </>}
        <Field label="Kapasite (kişi)" error={shown.capacity} hint={taken > 0 ? `En az ${taken} (satılan ve ayrılmış yer)` : undefined}>
          <input inputMode="numeric" className={inputClass} value={f.capacity} onChange={set('capacity')} />
        </Field>
        <Field label="En az katılımcı" error={shown.minPeople}><input inputMode="numeric" className={inputClass} value={f.minPeople} onChange={set('minPeople')} /></Field>
        <Field label="Bu tarihe özel yetişkin fiyatı" error={shown.priceAdult}><input inputMode="decimal" className={inputClass} value={f.priceAdult} onChange={set('priceAdult')} /></Field>
        <Field label="Bu tarihe özel çocuk fiyatı" error={shown.priceChild}><input inputMode="decimal" className={inputClass} value={f.priceChild} onChange={set('priceChild')} /></Field>
      </div>
      {error && <p role="alert" className="text-sm text-error">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" disabled={busy} onClick={() => onDone(false)}>Vazgeç</Button>
        <Button type="button" disabled={busy} onClick={() => void save()}>{busy ? 'Kaydediliyor' : 'Kaydet'}</Button>
      </div>
    </div>
  );
}
