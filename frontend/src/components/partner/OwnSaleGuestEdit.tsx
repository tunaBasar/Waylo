'use client';

/** D133: correct the guest details of an own sale (name, phone, persons, source, note); the rooms stay booked. */
import { useState } from 'react';
import { Button, inputClass } from '@/components/partner/ui';
import { partnerErrorMessage } from '@/lib/partner';
import { OWN_SALE_SOURCE_LABEL, ownSaleFormErrors, type OwnSale, type OwnSaleSource } from '@/lib/own-sales';
import { ownSalesApi } from '@/lib/own-sales-api';
import { cn } from '@/lib/utils';

export function OwnSaleGuestEdit({ hotelId, sale, onDone }: { hotelId: string; sale: OwnSale; onDone: (saved: boolean) => void }) {
  const [f, setF] = useState({
    guestName: sale.guestName ?? '', guestPhone: sale.guestPhone ?? '', persons: sale.persons ? String(sale.persons) : '',
    source: (sale.source ?? '') as OwnSaleSource | '', note: sale.note ?? '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    const errs = ownSaleFormErrors({ roomTypeId: sale.roomTypeId, checkIn: sale.checkIn, checkOut: sale.checkOut, rooms: String(sale.rooms), ...f }, sale.checkIn);
    const first = errs.guestPhone ?? errs.persons ?? errs.guestName ?? errs.note;
    if (first) { setError(first); return; }
    setBusy(true);
    setError(null);
    try {
      await ownSalesApi.update(hotelId, sale.id, {
        guestName: f.guestName.trim() || null, guestPhone: f.guestPhone.trim() || null,
        persons: f.persons ? Number(f.persons) : null, source: f.source || null, note: f.note.trim() || null,
      });
      onDone(true);
    } catch (e) {
      setError(partnerErrorMessage(e, 'Bilgiler kaydedilemedi'));
    } finally {
      setBusy(false);
    }
  }

  const field = 'flex flex-col gap-1 text-[11px] font-medium text-on-surface-variant';
  return (
    <div className="mt-2 grid gap-2 sm:grid-cols-2" data-testid="own-sale-guest-edit">
      <label className={field}>Misafir adı<input className={cn(inputClass, 'min-h-11')} maxLength={120} value={f.guestName} onChange={e => setF({ ...f, guestName: e.target.value })} /></label>
      <label className={field}>Telefon<input className={cn(inputClass, 'min-h-11')} type="tel" maxLength={30} value={f.guestPhone} onChange={e => setF({ ...f, guestPhone: e.target.value })} /></label>
      <label className={field}>Kişi sayısı<input className={cn(inputClass, 'min-h-11')} inputMode="numeric" value={f.persons} onChange={e => setF({ ...f, persons: e.target.value.replace(/\D/g, '') })} /></label>
      <label className={field}>Nereden geldi
        <select className={cn(inputClass, 'min-h-11')} value={f.source} onChange={e => setF({ ...f, source: e.target.value as OwnSaleSource | '' })}>
          <option value="">Seçin</option>
          {(Object.keys(OWN_SALE_SOURCE_LABEL) as OwnSaleSource[]).map(k => <option key={k} value={k}>{OWN_SALE_SOURCE_LABEL[k]}</option>)}
        </select>
      </label>
      <label className={cn(field, 'sm:col-span-2')}>Not<input className={cn(inputClass, 'min-h-11')} maxLength={500} value={f.note} onChange={e => setF({ ...f, note: e.target.value })} /></label>
      {error && <p role="alert" className="text-sm text-error sm:col-span-2">{error}</p>}
      <div className="flex gap-2 sm:col-span-2">
        <Button type="button" className="min-h-11" disabled={busy} onClick={() => void save()}>{busy ? 'Kaydediliyor' : 'Kaydet'}</Button>
        <Button type="button" variant="ghost" className="min-h-11" disabled={busy} onClick={() => onDone(false)}>Vazgeç</Button>
      </div>
    </div>
  );
}
