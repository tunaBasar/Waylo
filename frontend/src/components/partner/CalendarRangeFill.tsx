'use client';

/**
 * D137: "Hepsine oda sayısı" and "Hepsine fiyat" for a range of days of one room. One button that saves; nothing is
 * kept only on the screen. Goes through the existing inventory and rate writes.
 */
import { useRef, useState } from 'react';
import { useToast } from '@/components/Toast';
import { Button, Card, inputClass } from '@/components/partner/ui';
import { DateField } from '@/components/calendar/DateField';
import { parseTrAmount } from '@/lib/amount';
import { bulkRangeError } from '@/lib/calendar-bulk';
import { planRangeFill, rangeFillDoneText } from '@/lib/calendar-fill';
import { ownSaleErrorText } from '@/lib/own-sales';
import { ApiError } from '@/lib/api';
import { partnerApi, partnerErrorMessage, type IsoDate, type RatePlan, type RoomType } from '@/lib/partner';
import { WORDS } from '@/lib/hotel-words';
import { cn } from '@/lib/utils';

export function CalendarRangeFill({ hotelId, roomType, plans, currency, today, disabled, onDone }: {
  hotelId: string; roomType: RoomType; plans: RatePlan[]; currency: string; today: IsoDate; disabled: boolean;
  onDone: (savedCurrency: boolean) => void;
}) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState<IsoDate>('');
  const [to, setTo] = useState<IsoDate>('');
  const [rooms, setRooms] = useState('');
  const [price, setPrice] = useState('');
  const [planId, setPlanId] = useState<string>('ALL');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);

  const roomsN = rooms === '' ? null : Number(rooms);
  const priceN = price.trim() === '' ? null : parseTrAmount(price);
  const planIds = planId === 'ALL' ? plans.map(p => p.id) : [planId];

  async function save() {
    if (running.current) return;
    const rangeError = bulkRangeError(from, to);
    if (rangeError) { setError(rangeError); return; }
    if (roomsN !== null && (!Number.isInteger(roomsN) || roomsN < 0 || roomsN > 10000)) { setError('Oda sayısını 0 ile 10000 arasında yazın.'); return; }
    if (price.trim() !== '' && priceN == null) { setError('Fiyatı rakamla yazın, örneğin 1500.'); return; }
    if (roomsN === null && priceN == null) { setError('Oda sayısı veya fiyat yazın.'); return; }
    if (priceN != null && planIds.length === 0) { setError(`Önce bir ${WORDS.ratePlan.toLocaleLowerCase('tr')} ekleyin.`); return; }
    const plan = planRangeFill({ from, to, roomTypeId: roomType.id, rooms: roomsN, price: priceN ?? null, ratePlanIds: planIds,
      occupancy: roomType.maxOccupancy, currency });
    if (!plan) return;
    running.current = true;
    setBusy(true);
    setError(null);
    try {
      for (const items of plan.inventory) await partnerApi.updateInventory(hotelId, items, 'Takvim: tarih aralığına oda sayısı');
      for (const items of plan.rates) await partnerApi.updateRates(hotelId, items);
      toast.success(rangeFillDoneText(from, to, plan.days, roomsN, priceN ?? null));
      setOpen(false); setRooms(''); setPrice(''); setFrom(''); setTo('');
      onDone(plan.rates.length > 0);
    } catch (e) {
      const own = e instanceof ApiError ? ownSaleErrorText(e.code ?? undefined, e.message) : null;
      setError(own ?? partnerErrorMessage(e, 'Kaydedilemedi'));
      onDone(false);
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  if (!open) {
    return <Button variant="secondary" icon="date_range" className="min-h-11" disabled={disabled} onClick={() => setOpen(true)}>Tarih aralığına oda sayısı ve fiyat</Button>;
  }
  const cls = cn(inputClass, 'min-h-11');
  return (
    <Card className="p-3 space-y-3" data-testid="range-fill">
      <p className="text-sm text-on-surface">{roomType.name}: seçtiğiniz günlerin hepsine aynı {WORDS.allotment.toLocaleLowerCase('tr')} ve fiyat. Kaydet&apos;e basınca hemen kaydedilir.</p>
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <span className="block text-[11px] font-medium text-on-surface-variant">Başlangıç</span>
          <DateField kind="travel" ariaLabel="Başlangıç" value={from} min={today} onChange={setFrom} />
        </div>
        <div className="space-y-1">
          <span className="block text-[11px] font-medium text-on-surface-variant">Bitiş (dahil)</span>
          <DateField kind="travel" ariaLabel="Bitiş" value={to} min={from || today} onChange={setTo} />
        </div>
        <label className="space-y-1">
          <span className="block text-[11px] font-medium text-on-surface-variant">Hepsine oda sayısı</span>
          <input className={cn(cls, 'w-28')} inputMode="numeric" value={rooms} placeholder="Örn. 6" onChange={e => setRooms(e.target.value.replace(/\D/g, ''))} />
        </label>
        <label className="space-y-1">
          <span className="block text-[11px] font-medium text-on-surface-variant">Hepsine fiyat ({currency})</span>
          <input className={cn(cls, 'w-32')} inputMode="decimal" value={price} placeholder="Örn. 1500" onChange={e => setPrice(e.target.value)} />
        </label>
        {plans.length > 1 && (
          <label className="space-y-1">
            <span className="block text-[11px] font-medium text-on-surface-variant">{WORDS.ratePlan}</span>
            <select className={cls} value={planId} onChange={e => setPlanId(e.target.value)}>
              <option value="ALL">Hepsi</option>
              {plans.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
        )}
      </div>
      {error && <p role="alert" className="text-sm text-error">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button icon="save" className="min-h-11" disabled={busy} onClick={() => void save()}>{busy ? 'Kaydediliyor' : 'Kaydet'}</Button>
        <Button variant="ghost" className="min-h-11" disabled={busy} onClick={() => { setOpen(false); setError(null); }}>Vazgeç</Button>
      </div>
    </Card>
  );
}
