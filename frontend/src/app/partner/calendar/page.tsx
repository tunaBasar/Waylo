'use client';

/**
 * Inventory and rate calendar for the selected hotel.
 *
 * Shows a 14-day window for one room type: a row of allotment cells, a row of stop-sell toggles,
 * and one price row per active rate plan (at the room type's max occupancy). Edits are collected
 * locally and sent as two batch requests (inventory, then rates) when the user presses Kaydet.
 * The backend returns no row for days that were never set, so those cells start empty.
 */
import { sortRoomTypes } from '@/lib/room-type-order';
import { AMOUNT_ERROR, parseTrAmount } from '@/lib/amount';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useToast } from '@/components/Toast';
import { usePartner } from '@/lib/partner-context';
import {
  partnerApi,
  partnerErrorMessage,
  sectionErrorMessage,
  isVersionConflict,
  MEAL_PLAN_LABEL,
  type DailyInventory,
  type DailyRate,
  type InventoryUpdateItem,
  type IsoDate,
  type RatePlan,
  type RateUpdateItem,
  type RoomType,
} from '@/lib/partner';
import { Button, Card, EmptyState, LoadingRows, NeedsHotel, PageHeader, StatusPill, inputClass } from '@/components/partner/ui';
import { cn } from '@/lib/utils';
import { DateField } from '@/components/calendar/DateField';
import { bulkDoneText, bulkPreviewText, bulkRangeDays, bulkRangeError, dateRangeTitle, missingDaysText, planBulkStopSell } from '@/lib/calendar-bulk';
import { committedRooms, ownSoldText } from '@/lib/own-sales';
import { OwnSalesCard } from '@/components/partner/OwnSalesCard';
import { OWN_SALE_ANCHOR, OWN_SALE_BUTTON, OWN_SALE_LOWERED_HINT, allotmentLowered } from '@/lib/own-sales';

const WINDOW_DAYS = 14;
const MAX_AHEAD_DAYS = 730;

function toIso(d: Date): IsoDate {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDays(iso: IsoDate, n: number): IsoDate {
  const [y, m, d] = iso.split('-').map(Number);
  return toIso(new Date(y, m - 1, d + n));
}

function daysBetween(a: IsoDate, b: IsoDate): number {
  const [ay, am, ad] = a.split('-').map(Number);
  const [by, bm, bd] = b.split('-').map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000);
}

const WEEKDAY = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];

function dayLabel(iso: IsoDate) {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return { day: d, weekday: WEEKDAY[date.getDay()], weekend: date.getDay() === 0 || date.getDay() === 6 };
}

/** Local, unsaved edits. Keys: `${date}` for inventory, `${ratePlanId}|${date}` for rates. */
interface Edits {
  allotment: Record<string, string>;
  stopSell: Record<string, boolean>;
  amount: Record<string, string>;
}

const NO_EDITS: Edits = { allotment: {}, stopSell: {}, amount: {} };

/** Small marker on cells a partner typed by hand: automation rules never overwrite them. */
function ManualMark() {
  return <span className="ml-1 rounded bg-surface-container px-1 text-[9px] font-semibold text-on-surface-variant">Elle</span>;
}


/** "Tarih aralığını kapat / aç" (contract 4.7): one inventory write per room type, source MANUAL set by the server. */
function BulkRangeCard({ hotelId, roomTypes, today, disabled, onDone }: {
  hotelId: string; roomTypes: RoomType[]; today: IsoDate; disabled: boolean; onDone: () => void;
}) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState<IsoDate>('');
  const [to, setTo] = useState<IsoDate>('');
  const [close, setClose] = useState(true);
  const [picked, setPicked] = useState<string[] | null>(null); // null = all room types
  const [busy, setBusy] = useState(false);
  const running = useRef(false);

  const ids = picked ?? roomTypes.map(r => r.id);
  const rangeError = from && to ? bulkRangeError(from, to) : null;
  const days = from && to && !rangeError ? bulkRangeDays(from, to) : null;
  const ready = !!days && ids.length > 0;

  async function run() {
    if (running.current || !days || ids.length === 0) return;
    running.current = true;
    setBusy(true);
    try {
      const rows: Record<string, DailyInventory[]> = {};
      for (const id of ids) rows[id] = (await partnerApi.inventory(hotelId, from, to, id)).data ?? [];
      const plan = planBulkStopSell({ from, to, roomTypeIds: ids, close, rows });
      if (!plan) return;
      // Days without an inventory row stay open for sale once the calendar reaches them: say so before saving.
      if (close && plan.skipped > 0 && !window.confirm(`${missingDaysText(plan.skipped)} Devam edilsin mi?`)) return;
      let written = 0;
      for (const req of plan.requests) {
        await partnerApi.updateInventory(hotelId, req.items, close ? 'Tarih aralığı kapatma' : 'Tarih aralığı açma');
        written += req.items.length;
      }
      toast.success(written === 0
        ? 'Değişecek gün yok.'
        : bulkDoneText(plan, close));
      if (plan.skipped > 0) toast.success(missingDaysText(plan.skipped));
      setOpen(false);
      setFrom('');
      setTo('');
      setPicked(null);
      onDone();
    } catch (e) {
      toast.error(partnerErrorMessage(e, 'Kaydedilemedi'));
      onDone();
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <div>
        <Button variant="secondary" icon="event_busy" disabled={disabled} onClick={() => setOpen(true)}>Tarih aralığını kapat / aç</Button>
      </div>
    );
  }
  return (
    <Card className="p-3 space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <label className="space-y-1">
          <span className="text-[11px] font-medium text-on-surface-variant">Başlangıç</span>
          <DateField kind="travel" ariaLabel="Başlangıç" value={from} min={today} onChange={setFrom} />
        </label>
        <label className="space-y-1">
          <span className="text-[11px] font-medium text-on-surface-variant">Bitiş (dahil)</span>
          <DateField kind="travel" ariaLabel="Bitiş" value={to} min={from || today} onChange={setTo} />
        </label>
        <fieldset className="flex items-center gap-3">
          <legend className="sr-only">İşlem</legend>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="radio" name="bulk-action" className="h-5 w-5 accent-primary" checked={close} onChange={() => setClose(true)} />Kapat
          </label>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="radio" name="bulk-action" className="h-5 w-5 accent-primary" checked={!close} onChange={() => setClose(false)} />Aç
          </label>
        </fieldset>
      </div>
      <fieldset className="flex flex-wrap items-center gap-3">
        <legend className="text-[11px] font-medium text-on-surface-variant">Oda tipleri</legend>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" className="h-5 w-5 accent-primary" checked={picked === null} onChange={e => setPicked(e.target.checked ? null : [])} />
          Tüm oda tipleri
        </label>
        {picked !== null && roomTypes.map(r => (
          <label key={r.id} className="flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" className="h-5 w-5 accent-primary" checked={picked.includes(r.id)}
              onChange={e => setPicked(p => (e.target.checked ? [...(p ?? []), r.id] : (p ?? []).filter(x => x !== r.id)))} />
            {r.name}
          </label>
        ))}
      </fieldset>
      {rangeError && <p role="alert" className="text-sm text-error">{rangeError}</p>}
      {picked !== null && picked.length === 0 && <p role="alert" className="text-sm text-error">En az bir oda tipi seçin.</p>}
      {ready && <p role="status" className="text-sm text-on-surface-variant">{bulkPreviewText({ roomTypes: ids.length, days: days! }, close)}</p>}
      <div className="flex flex-wrap gap-2">
        <Button variant={close ? 'danger' : 'secondary'} disabled={busy || disabled || !ready} onClick={() => void run()}>
          {busy ? 'İşleniyor' : close ? 'Aralığı kapat' : 'Aralığı aç'}
        </Button>
        <Button variant="ghost" disabled={busy} onClick={() => setOpen(false)}>Vazgeç</Button>
      </div>
    </Card>
  );
}

export default function CalendarPage() {
  const toast = useToast();
  const { membership, hotelId, loading: workspaceLoading, setHasUnsavedChanges } = usePartner();
  const today = useMemo(() => toIso(new Date()), []);

  const [roomTypes, setRoomTypes] = useState<RoomType[]>([]);
  const [ratePlans, setRatePlans] = useState<RatePlan[]>([]);
  const [roomTypeId, setRoomTypeId] = useState<string | null>(null);
  const [from, setFrom] = useState<IsoDate>(today);
  const [inventory, setInventory] = useState<DailyInventory[]>([]);
  const [rates, setRates] = useState<DailyRate[]>([]);
  const [hotelCurrency, setHotelCurrency] = useState<string | null>(null);
  const [edits, setEdits] = useState<Edits>(NO_EDITS);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [gridLoading, setGridLoading] = useState(false);
  const [gridError, setGridError] = useState<string | null>(null);
  const [error, setError] = useState<{ err: unknown } | null>(null);
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);
  const gridRequest = useRef(0);

  const to = addDays(from, WINDOW_DAYS - 1);
  const dates = useMemo(() => Array.from({ length: WINDOW_DAYS }, (_, i) => addDays(from, i)), [from]);
  const roomType = roomTypes.find(r => r.id === roomTypeId) ?? null;
  const activePlans = ratePlans.filter(p => p.status === 'ACTIVE');
  // Locked to the hotel's existing currency; the partner chooses it only before the first price exists.
  const [chosenCurrency, setChosenCurrency] = useState('TRY');
  const currency = hotelCurrency ?? chosenCurrency;

  // ---- loading ----

  const loadCatalog = useCallback(async (hid: string) => {
    try {
      const [rt, rp, cur] = await Promise.all([
        partnerApi.roomTypes(hid),
        partnerApi.ratePlans(hid),
        partnerApi.rateCurrency(hid),
      ]);
      const types = sortRoomTypes((rt.data ?? []).filter(r => r.status === 'ACTIVE'));
      setRoomTypes(types);
      setRatePlans(rp.data ?? []);
      setRoomTypeId(prev => (types.some(t => t.id === prev) ? prev : types[0]?.id ?? null));
      setHotelCurrency(cur.data?.currency ?? null);
      setError(null);
    } catch (e) {
      setError({ err: e });
    } finally {
      setCatalogLoading(false);
    }
  }, []);

  const loadGrid = useCallback(async (hid: string, rtId: string, start: IsoDate) => {
    const request = ++gridRequest.current;
    setGridLoading(true);
    setGridError(null);
    try {
      const end = addDays(start, WINDOW_DAYS - 1);
      const [inv, rt] = await Promise.all([
        partnerApi.inventory(hid, start, end, rtId),
        partnerApi.rates(hid, start, end, rtId),
      ]);
      if (request !== gridRequest.current) return;
      setInventory(inv.data ?? []);
      setRates(rt.data ?? []);
    } catch (e) {
      if (request === gridRequest.current) {
        const message = e instanceof Error ? e.message : 'Takvim yüklenemedi';
        setGridError(message);
        toast.error(message);
      }
    } finally {
      if (request === gridRequest.current) setGridLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    if (!hotelId) return;
    let cancelled = false;
    void Promise.resolve().then(() => { if (!cancelled) return loadCatalog(hotelId); });
    return () => { cancelled = true; };
  }, [hotelId, loadCatalog]);

  const invalidateGrid = useCallback(() => { gridRequest.current++; }, []);

  useEffect(() => {
    if (!hotelId || !roomTypeId) return;
    let cancelled = false;
    // Room type and date window can only change when there are no unsaved edits (controls are
    // disabled otherwise), so starting from a clean edit set here never loses work.
    void Promise.resolve().then(() => {
      if (cancelled) return;
      setEdits(NO_EDITS);
      return loadGrid(hotelId, roomTypeId, from);
    });
    return () => { cancelled = true; invalidateGrid(); };
  }, [hotelId, roomTypeId, from, loadGrid, invalidateGrid]);

  // ---- derived cell values ----

  const invByDate = useMemo(() => new Map(inventory.map(r => [r.stayDate, r])), [inventory]);
  const rateByKey = useMemo(() => {
    const map = new Map<string, DailyRate>();
    if (!roomType) return map;
    for (const r of rates) {
      if (r.occupancy === roomType.maxOccupancy) map.set(`${r.ratePlanId}|${r.stayDate}`, r);
    }
    return map;
  }, [rates, roomType]);

  // Nights that have stock but where no occupancy (1..maxOccupancy) is priced on any active plan.
  // A single max-occupancy price covers 1..max through the backend fallback, so those nights are fine.
  const missingPrices = useMemo(() => {
    const result: IsoDate[] = [];
    if (!roomType) return result;
    const activeIds = new Set(activePlans.map(p => p.id));
    const priced = new Set(
      rates
        .filter(r => activeIds.has(r.ratePlanId) && r.occupancy >= 1 && r.occupancy <= roomType.maxOccupancy)
        .map(r => r.stayDate),
    );
    for (const row of inventory) {
      if (row.stopSell || row.available <= 0) continue;
      if (!priced.has(row.stayDate)) result.push(row.stayDate);
    }
    return result;
  }, [inventory, rates, roomType, activePlans]);

  const editable = (date: IsoDate) => daysBetween(today, date) >= -1 && daysBetween(today, date) <= MAX_AHEAD_DAYS;

  const allotmentValue = (date: IsoDate) =>
    edits.allotment[date] ?? (invByDate.get(date) ? String(invByDate.get(date)!.allotment) : '');
  const stopSellValue = (date: IsoDate) => edits.stopSell[date] ?? invByDate.get(date)?.stopSell ?? false;
  const amountValue = (planId: string, date: IsoDate) =>
    edits.amount[`${planId}|${date}`] ?? (rateByKey.get(`${planId}|${date}`) ? String(rateByKey.get(`${planId}|${date}`)!.amount) : '');

  const changeCount = Object.keys(edits.allotment).length + Object.keys(edits.stopSell).length + Object.keys(edits.amount).length;

  // Tell the workspace (hotel selector) and the browser that there is unsaved work.
  const dirty = changeCount > 0;
  useEffect(() => {
    setHasUnsavedChanges(dirty);
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, setHasUnsavedChanges]);
  useEffect(() => () => setHasUnsavedChanges(false), [setHasUnsavedChanges]);

  // ---- validation ----

  const allotmentError = (date: IsoDate): string | null => {
    const raw = edits.allotment[date];
    if (raw === undefined) return null;
    if (raw === '') return invByDate.get(date) ? 'Boş bırakılamaz' : null;
    const n = Number(raw);
    if (!Number.isInteger(n) || n < 0 || n > 10000) return '0-10000 arası tam sayı';
    const row = invByDate.get(date);
    if (row && n < committedRooms(row) + row.outOfService) return `En az ${committedRooms(row) + row.outOfService} (satılmış)`;
    return null;
  };

  const amountError = (key: string): string | null => {
    const raw = edits.amount[key];
    if (raw === undefined || raw === '') return null;
    if (parseTrAmount(raw) == null) return /^\s*0+([.,]0+)?\s*$/.test(raw) ? 'Sıfırdan büyük olmalı' : AMOUNT_ERROR;
    return null;
  };

  const stopSellNeedsAllotment = (date: IsoDate) =>
    edits.stopSell[date] !== undefined && !invByDate.get(date) && (edits.allotment[date] ?? '') === '';

  const hasErrors =
    dates.some(d => allotmentError(d) || stopSellNeedsAllotment(d)) ||
    Object.keys(edits.amount).some(k => amountError(k));

  // ---- save ----

  async function save() {
    if (!hotelId || !roomType || inFlight.current || gridLoading || gridError || changeCount === 0 || hasErrors) return;
    inFlight.current = true;
    setSaving(true);

    const invItems: InventoryUpdateItem[] = [];
    for (const date of dates) {
      const a = edits.allotment[date];
      const s = edits.stopSell[date];
      if (a === undefined && s === undefined) continue;
      if (a === '' && s === undefined) continue;
      const row = invByDate.get(date);
      invItems.push({
        roomTypeId: roomType.id,
        stayDate: date,
        ...(a !== undefined && a !== '' ? { allotment: Number(a) } : {}),
        ...(s !== undefined ? { stopSell: s } : {}),
        expectedVersion: row?.version ?? null,
      });
    }

    const rateItems: RateUpdateItem[] = [];
    for (const [key, raw] of Object.entries(edits.amount)) {
      if (raw.trim() === '') continue;
      const [ratePlanId, stayDate] = key.split('|');
      rateItems.push({
        roomTypeId: roomType.id,
        ratePlanId,
        stayDate,
        occupancy: roomType.maxOccupancy,
        amount: parseTrAmount(raw) ?? 0,
        currency,
        expectedVersion: rateByKey.get(key)?.version ?? null,
      });
    }

    let inventorySaved = false;
    try {
      if (invItems.length) {
        await partnerApi.updateInventory(hotelId, invItems, 'Takvim ekranından güncelleme');
        inventorySaved = true;
      }
      if (rateItems.length) {
        await partnerApi.updateRates(hotelId, rateItems);
        if (!hotelCurrency) setHotelCurrency(currency);
      }
      toast.success(`${invItems.length + rateItems.length} gün güncellendi`);
      setEdits(NO_EDITS);
      await loadGrid(hotelId, roomType.id, from);
    } catch (e) {
      toast.error(partnerErrorMessage(e, 'Kaydedilemedi'));
      if (isVersionConflict(e)) {
        // Someone else changed these days: the versions in the edits are stale. Show fresh data and
        // let the partner re-enter, instead of silently overwriting the other change.
        setEdits(NO_EDITS);
      } else if (inventorySaved) {
        // Inventory went through, rates failed: keep only the rate edits so they can be fixed and resent.
        setEdits(x => ({ ...x, allotment: {}, stopSell: {} }));
      }
      // Other errors (e.g. one invalid value): keep every edit so the partner can fix it.
      await loadGrid(hotelId, roomType.id, from);
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  // ---- bulk fill helper ----

  const [bulkAllotment, setBulkAllotment] = useState('');
  const applyBulk = () => {
    if (bulkAllotment === '' || inFlight.current || gridLoading) return;
    setEdits(e => {
      const allotment = { ...e.allotment };
      for (const d of dates) if (editable(d)) allotment[d] = bulkAllotment;
      return { ...e, allotment };
    });
  };

  // ---- render ----

  if (workspaceLoading) return <LoadingRows />;
  if (!hotelId) return <div className="space-y-space-md"><PageHeader title="Müsaitlik ve fiyat takvimi" /><NeedsHotel /></div>;
  if (catalogLoading) return <LoadingRows />;
  if (error) return <EmptyState icon="error" title="Yüklenemedi" description={sectionErrorMessage(error.err, membership?.roles, 'Katalog yüklenemedi')} />;
  if (roomTypes.length === 0) {
    return <EmptyState icon="bed" title="Aktif oda tipi yok"
      description="Takvimi kullanmak için Oda tipleri sayfasından en az bir aktif oda tipi tanımlayın." />;
  }

  const gridBlocked = gridLoading || gridError !== null;
  const canGoBack = daysBetween(today, from) > -1;

  return (
    <div className="space-y-space-md">
      <PageHeader
        title="Müsaitlik ve fiyat takvimi"
        subtitle={`Takvim odanın tam kapasitesi (${roomType?.maxOccupancy ?? ''} kişi) için fiyatı gösterir. Daha az kişinin fiyatı varsa o uygulanır; yoksa bu fiyat geçerlidir (kişi başı fiyatlar: Otomatik takvim). Para birimi ${currency}`}
        actions={
          <>
            {changeCount > 0 && <StatusPill tone="warning">{changeCount} kaydedilmemiş değişiklik</StatusPill>}
            <Button variant="secondary" icon="call" disabled={changeCount > 0 || saving || gridBlocked}
              onClick={() => {
                if (window.location.hash === `#${OWN_SALE_ANCHOR}`) window.dispatchEvent(new HashChangeEvent('hashchange'));
                else window.location.hash = OWN_SALE_ANCHOR;
              }}>{OWN_SALE_BUTTON}</Button>
            <Button variant="ghost" icon="undo" disabled={changeCount === 0 || saving} onClick={() => setEdits(NO_EDITS)}>Geri al</Button>
            <Button icon="save" disabled={changeCount === 0 || hasErrors || saving || gridBlocked} onClick={save}>
              {saving ? 'Kaydediliyor' : 'Kaydet'}
            </Button>
          </>
        }
      />

      <Card className="p-3 flex flex-wrap items-end gap-3">
        <label className="space-y-1 min-w-[200px]">
          <span className="text-[11px] font-medium text-on-surface-variant">Oda tipi</span>
          <select className={inputClass} value={roomTypeId ?? ''} disabled={changeCount > 0 || saving || gridLoading}
            onChange={e => setRoomTypeId(e.target.value)}>
            {roomTypes.map(r => <option key={r.id} value={r.id}>{r.name} ({r.code})</option>)}
          </select>
        </label>
        <div className="flex items-center gap-1">
          <Button variant="ghost" icon="chevron_left" disabled={!canGoBack || changeCount > 0 || saving || gridLoading}
            onClick={() => setFrom(f => (daysBetween(today, addDays(f, -WINDOW_DAYS)) < -1 ? addDays(today, -1) : addDays(f, -WINDOW_DAYS)))}>
            Önceki
          </Button>
          <Button variant="ghost" disabled={changeCount > 0 || saving || gridLoading || from === today} onClick={() => setFrom(today)}>Bugün</Button>
          <Button variant="ghost" disabled={changeCount > 0 || saving || gridLoading || daysBetween(today, to) >= MAX_AHEAD_DAYS}
            onClick={() => setFrom(f => addDays(f, WINDOW_DAYS))}>
            Sonraki<span aria-hidden="true" className="material-symbols-outlined text-[18px]">chevron_right</span>
          </Button>
        </div>
        <div className="flex items-end gap-2 ml-auto">
          {!hotelCurrency && (
            <label className="space-y-1" title="İlk fiyat kaydedildikten sonra otelin para birimi değiştirilemez">
              <span className="text-[11px] font-medium text-on-surface-variant">Para birimi</span>
              <select className={cn(inputClass, 'w-24')} value={chosenCurrency} disabled={saving || gridLoading} onChange={e => { if (!inFlight.current) setChosenCurrency(e.target.value); }}>
                {['TRY', 'EUR', 'USD', 'GBP'].map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
          )}
          <label className="space-y-1">
            <span className="text-[11px] font-medium text-on-surface-variant">Tüm günlere kontenjan</span>
            <input className={cn(inputClass, 'w-24')} inputMode="numeric" value={bulkAllotment} disabled={saving || gridLoading}
              onChange={e => setBulkAllotment(e.target.value.replace(/\D/g, ''))} placeholder="Örn. 10" />
          </label>
          <Button variant="secondary" disabled={bulkAllotment === '' || saving || gridBlocked} onClick={applyBulk}>Uygula</Button>
        </div>
        {changeCount > 0 && (
          <p className="w-full text-xs text-on-surface-variant">Oda tipi veya tarih değiştirmeden önce değişiklikleri kaydedin ya da geri alın.</p>
        )}
        {allotmentLowered(edits.allotment, d => invByDate.get(d)?.allotment) && (
          <p className="w-full text-xs text-on-surface" data-testid="own-sale-hint">{OWN_SALE_LOWERED_HINT}</p>
        )}
      </Card>

      {hotelId && (
        <BulkRangeCard hotelId={hotelId} roomTypes={roomTypes} today={today} disabled={changeCount > 0 || saving || gridBlocked}
          onDone={() => { if (roomTypeId) void loadGrid(hotelId, roomTypeId, from); }} />
      )}

      {gridError && (
        <Card className="p-3 flex items-center gap-3 text-error">
          <span className="flex-1 text-sm">{gridError}. Düzenlemeleriniz korunuyor. Devam etmeden önce takvimi yeniden yükleyin.</span>
          <Button variant="ghost" onClick={() => { if (hotelId && roomTypeId) void loadGrid(hotelId, roomTypeId, from); }}>Tekrar dene</Button>
        </Card>
      )}
      {missingPrices.length > 0 && (
        <Card className="p-3 text-sm text-on-surface">
          <div role="status" data-testid="calendar-missing-prices">
            <span className="font-medium">Bu gecelerde oda var ama fiyat yok: </span>
            {missingPrices.join(', ')}.
            {' '}Fiyat girilmediği için müşteriler bu tarihleri göremeyebilir.
          </div>
        </Card>
      )}
      <Card className={cn('overflow-x-auto', gridBlocked && 'opacity-60 pointer-events-none')}>
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 bg-surface-container-lowest text-left px-3 py-2 text-xs font-medium text-on-surface-variant min-w-[170px]">
                {dateRangeTitle(from, to)}
              </th>
              {dates.map(d => {
                const l = dayLabel(d);
                return (
                  <th key={d} className={cn('px-1 py-2 text-center min-w-[78px]', l.weekend && 'bg-surface-container-low', d === today && 'text-primary')}>
                    <div className="text-[11px] font-medium text-on-surface-variant">{l.weekday}</div>
                    <div className="text-base font-semibold">{l.day}</div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            <tr className="border-t border-outline-variant/50">
              <td className="sticky left-0 z-10 bg-surface-container-lowest px-3 py-2">
                <div className="font-medium text-on-surface">Kontenjan</div>
                <div className="text-[11px] text-on-surface-variant">Satılabilir oda sayısı</div>
              </td>
              {dates.map(d => {
                const err = allotmentError(d);
                const row = invByDate.get(d);
                const changed = edits.allotment[d] !== undefined;
                return (
                  <td key={d} className="px-1 py-1.5 align-top">
                    <input
                      aria-label={`Kontenjan ${d}`}
                      className={cn(inputClass, 'px-1.5 text-center', changed && 'border-2 border-primary bg-primary-fixed font-semibold', err && 'border-error')}
                      inputMode="numeric" disabled={!editable(d) || saving || gridBlocked} placeholder="-"
                      value={allotmentValue(d)}
                      onChange={e => {
                        if (inFlight.current || gridLoading) return;
                        const v = e.target.value.replace(/\D/g, '');
                        setEdits(x => ({ ...x, allotment: { ...x.allotment, [d]: v } }));
                      }} />
                    {err ? <div className="text-[10px] text-error mt-0.5 leading-tight">{err}</div>
                      : row ? <div className="text-[10px] text-on-surface-variant mt-0.5 text-center">{row.available} boş{row.source === 'MANUAL' && <ManualMark />}</div> : null}
                    {!err && ownSoldText(row?.ownSold) && <div className="text-[10px] font-medium text-on-surface-variant mt-0.5 text-center leading-tight">{ownSoldText(row?.ownSold)}</div>}
                  </td>
                );
              })}
            </tr>
            <tr className="border-t border-outline-variant/50">
              <td className="sticky left-0 z-10 bg-surface-container-lowest px-3 py-2">
                <div className="font-medium text-on-surface">Satış durumu</div>
                <div className="text-[11px] text-on-surface-variant">Kapalı günler satılmaz</div>
              </td>
              {dates.map(d => {
                const closed = stopSellValue(d);
                const needsAllot = stopSellNeedsAllotment(d);
                return (
                  <td key={d} className="px-1 py-1.5 text-center align-top">
                    <div className={cn('text-[11px] font-semibold mb-0.5', closed ? 'text-error' : 'text-on-surface-variant')}>
                      {closed ? 'Kapalı' : 'Satışta'}
                    </div>
                    <button
                      type="button" aria-label={`${closed ? 'Aç' : 'Kapat'} ${d}`}
                      disabled={!editable(d) || saving || gridBlocked}
                      onClick={() => { if (!inFlight.current && !gridLoading) setEdits(x => ({ ...x, stopSell: { ...x.stopSell, [d]: !closed } })); }}
                      className={cn(
                        'min-w-[3.25rem] h-11 px-1 rounded-lg inline-flex items-center justify-center transition-colors disabled:opacity-40',
                        closed ? 'bg-error-container text-on-error-container' : 'bg-surface-container text-on-surface-variant hover:bg-surface-container-high',
                        edits.stopSell[d] !== undefined && 'ring-2 ring-primary',
                      )}>
                      <span className="text-[11px] font-medium">{closed ? 'Aç' : 'Kapat'}</span>
                    </button>
                    {needsAllot && <div className="text-[10px] text-error mt-0.5 leading-tight">Önce kontenjan</div>}
                  </td>
                );
              })}
            </tr>
            {activePlans.length === 0 ? (
              <tr className="border-t border-outline-variant/50">
                <td colSpan={WINDOW_DAYS + 1} className="px-3 py-4 text-sm text-on-surface-variant">
                  Fiyat girmek için Fiyat planları sayfasından aktif bir plan ekleyin.
                </td>
              </tr>
            ) : activePlans.map(plan => (
              <tr key={plan.id} className="border-t border-outline-variant/50">
                <td className="sticky left-0 z-10 bg-surface-container-lowest px-3 py-2">
                  <div className="font-medium text-on-surface">{plan.name}</div>
                  <div className="text-[11px] text-on-surface-variant">{MEAL_PLAN_LABEL[plan.mealPlan]}, gecelik {currency}</div>
                </td>
                {dates.map(d => {
                  const key = `${plan.id}|${d}`;
                  const err = amountError(key);
                  const changed = edits.amount[key] !== undefined;
                  return (
                    <td key={d} className="px-1 py-1.5 align-top">
                      <input
                        aria-label={`${plan.name} fiyat ${d}`}
                        className={cn(inputClass, 'px-1.5 text-right', changed && 'border-2 border-primary bg-primary-fixed font-semibold', err && 'border-error')}
                        inputMode="decimal" disabled={!editable(d) || saving || gridBlocked} placeholder="-"
                        value={amountValue(plan.id, d)}
                        onChange={e => {
                          if (inFlight.current || gridLoading) return;
                          const v = e.target.value.replace(/[^\d.,]/g, '');
                          setEdits(x => ({ ...x, amount: { ...x.amount, [key]: v } }));
                        }} />
                      {err ? <div className="text-[10px] text-error mt-0.5 leading-tight">{err}</div>
                        : rateByKey.get(key)?.source === 'MANUAL' ? <div className="text-[10px] text-on-surface-variant mt-0.5 text-center"><ManualMark /></div> : null}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      {hotelId && (
        <OwnSalesCard hotelId={hotelId} roomTypes={roomTypes} roomTypeId={roomTypeId} from={from} to={to} today={today}
          disabled={changeCount > 0 || saving || gridBlocked}
          onChanged={() => { if (roomTypeId) void loadGrid(hotelId, roomTypeId, from); }} />
      )}

      <p className="text-xs text-on-surface-variant">
        Boş hücreler henüz tanımlanmamış günlerdir. Bir günü satışa açmak için kontenjan ve en az bir fiyat girin.
        Fiyat silme bu ekranda henüz yok. Fiyatlar 1.250 veya 1250,50 şeklinde yazılabilir.
      </p>
      <p className="text-xs text-on-surface-variant" data-testid="calendar-manual-legend">
        <ManualMark /> Elle girilen günler otomatik kurallarla değişmez.
      </p>
    </div>
  );
}