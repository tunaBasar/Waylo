'use client';

/**
 * The quick form "Telefonla gelen rezervasyonu ekle" (D123 4.1, D133): used in "Gelenler" (every hotel role, the
 * reception answers the phone) and in the calendar card. Saving is atomic on the server: every night or none.
 */
import { useRef, useState } from 'react';
import { useToast } from '@/components/Toast';
import { Button, inputClass } from '@/components/partner/ui';
import { DateField } from '@/components/calendar/DateField';
import { ApiError } from '@/lib/api';
import { FormError, fieldErrorProps, useFormError } from '@/lib/form-errors';
import { partnerErrorMessage, type RoomType } from '@/lib/partner';
import { OWN_SALE_PRIVACY_NOTE, OWN_SALE_SOURCE_LABEL, type OwnSaleSource, ownSaleErrorText, ownSaleFormErrors, type OwnSaleField, type OwnSaleForm } from '@/lib/own-sales';
import { ownSalesApi } from '@/lib/own-sales-api';
import { cn } from '@/lib/utils';

const EMPTY: Omit<OwnSaleForm, 'roomTypeId'> = { checkIn: '', checkOut: '', rooms: '1', guestName: '', note: '', guestPhone: '', persons: '', source: '' };

export function ownSaleErrorMessage(e: unknown, fallback: string): string {
  if (e instanceof ApiError) return ownSaleErrorText(e.code ?? undefined, e.message) ?? partnerErrorMessage(e, fallback);
  return partnerErrorMessage(e, fallback);
}

export function OwnSaleQuickForm({ hotelId, roomTypes, roomTypeId, today, defaultCheckIn, onSaved, onCancel }: {
  hotelId: string; roomTypes: RoomType[]; roomTypeId: string | null; today: string; defaultCheckIn?: string;
  onSaved: () => void | Promise<void>; onCancel: () => void;
}) {
  const toast = useToast();
  const [form, setForm] = useState<OwnSaleForm>({ roomTypeId: roomTypeId ?? (roomTypes.length === 1 ? roomTypes[0].id : ''), ...EMPTY, checkIn: defaultCheckIn ?? '' });
  const [shown, setShown] = useState<Partial<Record<OwnSaleField, string>>>({});
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const { error, attempt, setError } = useFormError();
  const set = (k: OwnSaleField, v: string) => setForm(f => ({ ...f, [k]: v }));

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    if (running.current) return;
    const errs = ownSaleFormErrors(form, today);
    setShown(errs);
    if (Object.keys(errs).length) { setError('Lütfen işaretli alanları düzeltin.'); return; }
    running.current = true;
    setBusy(true);
    try {
      await ownSalesApi.create(hotelId, {
        roomTypeId: form.roomTypeId, checkIn: form.checkIn, checkOut: form.checkOut, rooms: Number(form.rooms),
        ...(form.guestName.trim() ? { guestName: form.guestName.trim() } : {}),
        ...(form.note.trim() ? { note: form.note.trim() } : {}),
        ...(form.guestPhone?.trim() ? { guestPhone: form.guestPhone.trim() } : {}),
        ...(form.persons ? { persons: Number(form.persons) } : {}),
        ...(form.source ? { source: form.source } : {}),
      });
      toast.success('Rezervasyon kaydedildi. Bu odalar artık Waylo\'da satılmaz.');
      setForm({ roomTypeId: form.roomTypeId, ...EMPTY });
      setError(null);
      await onSaved();
    } catch (e) {
      setError(ownSaleErrorMessage(e, 'Rezervasyon kaydedilemedi'));
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="own-sale-form">
      <label className="space-y-1">
        <span className="text-[11px] font-medium text-on-surface-variant">Oda tipi</span>
        <select className={cn(inputClass, 'min-h-11')} value={form.roomTypeId} onChange={e => set('roomTypeId', e.target.value)}
          {...fieldErrorProps('os-rt-err', shown.roomTypeId)}>
          <option value="">Seçin</option>
          {roomTypes.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
        {shown.roomTypeId && <span id="os-rt-err" className="text-xs text-error">{shown.roomTypeId}</span>}
      </label>
      <div className="space-y-1">
        <span className="text-[11px] font-medium text-on-surface-variant">Giriş</span>
        <DateField kind="travel" ariaLabel="Giriş" value={form.checkIn} min={today} onChange={v => set('checkIn', v)}
          invalid={!!shown.checkIn} errorId="os-in-err" />
        {shown.checkIn && <span id="os-in-err" className="text-xs text-error">{shown.checkIn}</span>}
      </div>
      <div className="space-y-1">
        <span className="text-[11px] font-medium text-on-surface-variant">Çıkış</span>
        <DateField kind="travel" ariaLabel="Çıkış" value={form.checkOut} min={form.checkIn || today} onChange={v => set('checkOut', v)}
          invalid={!!shown.checkOut} errorId="os-out-err" />
        {shown.checkOut && <span id="os-out-err" className="text-xs text-error">{shown.checkOut}</span>}
      </div>
      <label className="space-y-1">
        <span className="text-[11px] font-medium text-on-surface-variant">Oda sayısı</span>
        <input className={cn(inputClass, 'min-h-11')} inputMode="numeric" value={form.rooms}
          onChange={e => set('rooms', e.target.value.replace(/\D/g, ''))} {...fieldErrorProps('os-rooms-err', shown.rooms)} />
        {shown.rooms && <span id="os-rooms-err" className="text-xs text-error">{shown.rooms}</span>}
      </label>
      <label className="space-y-1">
        <span className="text-[11px] font-medium text-on-surface-variant">Misafir adı (isteğe bağlı)</span>
        <input className={cn(inputClass, 'min-h-11')} value={form.guestName} maxLength={120}
          onChange={e => set('guestName', e.target.value)} {...fieldErrorProps('os-guest-err', shown.guestName)} />
        {shown.guestName && <span id="os-guest-err" className="text-xs text-error">{shown.guestName}</span>}
      </label>
      <label className="space-y-1">
        <span className="text-[11px] font-medium text-on-surface-variant">Telefon (isteğe bağlı)</span>
        <input className={cn(inputClass, 'min-h-11')} type="tel" inputMode="tel" value={form.guestPhone ?? ''} maxLength={30}
          onChange={e => set('guestPhone', e.target.value)} {...fieldErrorProps('os-phone-err', shown.guestPhone)} />
        {shown.guestPhone && <span id="os-phone-err" className="text-xs text-error">{shown.guestPhone}</span>}
      </label>
      <label className="space-y-1">
        <span className="text-[11px] font-medium text-on-surface-variant">Kişi sayısı (isteğe bağlı)</span>
        <input className={cn(inputClass, 'min-h-11')} inputMode="numeric" value={form.persons ?? ''}
          onChange={e => set('persons', e.target.value.replace(/\D/g, ''))} {...fieldErrorProps('os-persons-err', shown.persons)} />
        {shown.persons && <span id="os-persons-err" className="text-xs text-error">{shown.persons}</span>}
      </label>
      <label className="space-y-1">
        <span className="text-[11px] font-medium text-on-surface-variant">Nereden geldi (isteğe bağlı)</span>
        <select className={cn(inputClass, 'min-h-11')} value={form.source ?? ''} onChange={e => set('source', e.target.value)}>
          <option value="">Seçin</option>
          {(Object.keys(OWN_SALE_SOURCE_LABEL) as OwnSaleSource[]).map(k => <option key={k} value={k}>{OWN_SALE_SOURCE_LABEL[k]}</option>)}
        </select>
      </label>
      <label className="space-y-1">
        <span className="text-[11px] font-medium text-on-surface-variant">Not (isteğe bağlı)</span>
        <input className={cn(inputClass, 'min-h-11')} value={form.note} maxLength={500}
          onChange={e => set('note', e.target.value)} {...fieldErrorProps('os-note-err', shown.note)} />
        {shown.note && <span id="os-note-err" className="text-xs text-error">{shown.note}</span>}
      </label>
      <div className="sm:col-span-2 lg:col-span-3 flex flex-wrap items-center gap-2">
        <Button type="submit" icon="save" className="min-h-11" disabled={busy}>{busy ? 'Kaydediliyor' : 'Rezervasyonu kaydet'}</Button>
        <Button type="button" variant="ghost" className="min-h-11" disabled={busy} onClick={() => { setError(null); setShown({}); onCancel(); }}>Vazgeç</Button>
        <FormError message={error} attempt={attempt} className="text-sm text-error w-full" />
        <p className="w-full text-xs text-on-surface-variant">{OWN_SALE_PRIVACY_NOTE}</p>
      </div>
    </form>
  );
}
