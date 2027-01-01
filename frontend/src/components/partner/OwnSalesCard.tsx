'use client';

/**
 * "Kendi satışımı ekle" and the list of rooms the hotel sold itself (D123 4.1), shown under the calendar grid.
 * Saving is atomic on the server: it books every night or none and names the first night without a free room.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useToast } from '@/components/Toast';
import { Button, Card, inputClass } from '@/components/partner/ui';
import { DateField } from '@/components/calendar/DateField';
import { ApiError } from '@/lib/api';
import { FormError, fieldErrorProps, useFormError } from '@/lib/form-errors';
import { partnerErrorMessage, type RoomType } from '@/lib/partner';
import { OWN_SALE_ANCHOR, OWN_SALE_BUTTON, OWN_SALE_PRIVACY_NOTE, OWN_SALE_SOURCE_LABEL, type OwnSaleSource, ownSaleErrorText, ownSaleFormErrors, ownSaleSummary, type OwnSale, type OwnSaleField, type OwnSaleForm } from '@/lib/own-sales';
import { ownSalesApi } from '@/lib/own-sales-api';
import { OwnSaleGuestEdit } from './OwnSaleGuestEdit';
import { cn } from '@/lib/utils';

const EMPTY: Omit<OwnSaleForm, 'roomTypeId'> = { checkIn: '', checkOut: '', rooms: '1', guestName: '', note: '', guestPhone: '', persons: '', source: '' };

function errorText(e: unknown, fallback: string): string {
  if (e instanceof ApiError) return ownSaleErrorText(e.code ?? undefined, e.message) ?? partnerErrorMessage(e, fallback);
  return partnerErrorMessage(e, fallback);
}

export function OwnSalesCard({ hotelId, roomTypes, roomTypeId, from, to, today, disabled, onChanged }: {
  hotelId: string; roomTypes: RoomType[]; roomTypeId: string | null; from: string; to: string; today: string;
  disabled: boolean; onChanged: () => void;
}) {
  const toast = useToast();
  const [sales, setSales] = useState<OwnSale[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<OwnSaleForm>({ roomTypeId: roomTypeId ?? '', ...EMPTY });
  const [shown, setShown] = useState<Partial<Record<OwnSaleField, string>>>({});
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const running = useRef(false);
  const { error, attempt, setError } = useFormError();

  const load = useCallback(async () => {
    try {
      setSales((await ownSalesApi.list(hotelId, from, to)).data ?? []);
      setLoadError(null);
    } catch (e) {
      setLoadError(errorText(e, 'Satışlarınız yüklenemedi'));
    }
  }, [hotelId, from, to]);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => { if (!cancelled) return load(); });
    return () => { cancelled = true; };
  }, [load]);

  const set = (k: OwnSaleField, v: string) => setForm(f => ({ ...f, [k]: v }));

  // /partner/calendar#telefon-rezervasyonu (orders page, calendar header) opens the form
  const cardRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const openFromHash = () => {
      if (window.location.hash !== `#${OWN_SALE_ANCHOR}`) return;
      setOpen(true);
      setForm(f => ({ ...f, roomTypeId: f.roomTypeId || roomTypeId || '' }));
      cardRef.current?.scrollIntoView({ block: 'start' });
    };
    openFromHash();
    window.addEventListener('hashchange', openFromHash);
    return () => window.removeEventListener('hashchange', openFromHash);
  }, [roomTypeId]);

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
      toast.success('Satışınız kaydedildi. Bu odalar artık Waylo\'da satılmaz.');
      setForm({ roomTypeId: form.roomTypeId, ...EMPTY });
      setError(null);
      setOpen(false);
      await load();
      onChanged();
    } catch (e) {
      setError(errorText(e, 'Satış kaydedilemedi'));
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  async function takeBack(s: OwnSale) {
    if (running.current) return;
    if (!window.confirm(`${ownSaleSummary(s)} satışını geri almak istiyor musunuz? Odalar yeniden satışa açılır.`)) return;
    running.current = true;
    setBusy(true);
    try {
      await ownSalesApi.cancel(hotelId, s.id);
      toast.success('Satış geri alındı, odalar yeniden satışta.');
      await load();
      onChanged();
    } catch (e) {
      toast.error(errorText(e, 'Satış geri alınamadı'));
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  const rtName = (id: string) => roomTypes.find(r => r.id === id)?.name ?? 'Oda tipi';
  const active = sales.filter(s => !s.cancelledAt);

  return (
    <div ref={cardRef} id={OWN_SALE_ANCHOR} className="scroll-mt-4">
    <Card className="p-3 space-y-3" data-testid="own-sales">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex-1 min-w-[200px]">
          <h2 className="font-medium text-on-surface">Telefon ve resepsiyon rezervasyonları</h2>
          <p className="text-xs text-on-surface-variant">Telefonla veya resepsiyonda sattığınız odaları girin, Waylo bu odaları satmaz.</p>
        </div>
        <Button variant="secondary" icon="add" className="min-h-11" disabled={disabled || busy} aria-expanded={open}
          onClick={() => { setOpen(o => !o); setForm(f => ({ ...f, roomTypeId: f.roomTypeId || roomTypeId || '' })); }}>
          {OWN_SALE_BUTTON}
        </Button>
      </div>

      {open && (
        <form onSubmit={submit} noValidate className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="space-y-1">
            <span className="text-[11px] font-medium text-on-surface-variant">Oda tipi</span>
            <select className={cn(inputClass, 'min-h-11')} value={form.roomTypeId} onChange={e => set('roomTypeId', e.target.value)}
              {...fieldErrorProps('os-rt-err', shown.roomTypeId)}>
              <option value="">Seçin</option>
              {roomTypes.map(r => <option key={r.id} value={r.id}>{r.name} ({r.code})</option>)}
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
            <Button type="submit" icon="save" className="min-h-11" disabled={busy}>{busy ? 'Kaydediliyor' : 'Satışı kaydet'}</Button>
            <Button type="button" variant="ghost" className="min-h-11" disabled={busy} onClick={() => { setOpen(false); setError(null); setShown({}); }}>Vazgeç</Button>
            <FormError message={error} attempt={attempt} className="text-sm text-error w-full" />
            <p className="w-full text-xs text-on-surface-variant">{OWN_SALE_PRIVACY_NOTE}</p>
          </div>
        </form>
      )}

      {loadError ? (
        <p className="text-sm text-error">{loadError}</p>
      ) : active.length === 0 ? (
        <p className="text-sm text-on-surface-variant">Bu tarihlerde girdiğiniz satış yok.</p>
      ) : (
        <ul className="divide-y divide-outline-variant/50">
          {active.map(s => (
            <li key={s.id} className="py-2 flex flex-wrap items-center gap-2">
              <div className="flex-1 min-w-[200px] text-sm">
                <div className="font-medium text-on-surface">{rtName(s.roomTypeId)}: {ownSaleSummary(s)}</div>
                {(s.guestName || s.note || s.guestPhone || s.persons || s.source) && (
                  <div className="text-xs text-on-surface-variant">{[s.guestName, s.guestPhone, s.persons ? `${s.persons} kişi` : null,
                    s.source ? OWN_SALE_SOURCE_LABEL[s.source] : null, s.note].filter(Boolean).join(', ')}</div>
                )}
                {editingId === s.id && (
                  <OwnSaleGuestEdit hotelId={hotelId} sale={s} onDone={async saved => { setEditingId(null); if (saved) await load(); }} />
                )}
              </div>
              <Button variant="ghost" icon="edit" className="min-h-11" disabled={busy} onClick={() => setEditingId(s.id)}>Bilgileri düzelt</Button>
              <Button variant="ghost" icon="undo" className="min-h-11" disabled={disabled || busy} onClick={() => takeBack(s)}>Geri al</Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
    </div>
  );
}
