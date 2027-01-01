'use client';

/**
 * "Toplu fiyat" (D123 4.2): change the existing prices of several hotels of the organization at once.
 * Preview first (nights, lowest and highest old and new price, warnings), then apply. Every change is listed below
 * and can be undone as a whole while nobody changed the same nights since.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useToast } from '@/components/Toast';
import { usePartner } from '@/lib/partner-context';
import { partnerApi, partnerErrorMessage, sectionErrorMessage, type RatePlan, type RoomType } from '@/lib/partner';
import { ApiError } from '@/lib/api';
import { Button, Card, EmptyState, LoadingRows, PageHeader, StatusPill, inputClass } from '@/components/partner/ui';
import { DateField } from '@/components/calendar/DateField';
import { FormError, fieldErrorProps, useFormError } from '@/lib/form-errors';
import { cn } from '@/lib/utils';
import {
  BULK_ACTION_LABEL, BULK_ROUNDINGS, ROUNDING_LABEL, WEEKDAYS, bulkFormErrors, changedNightsText, operationText, parseBulkValue,
  rangeText, warningText, weekdaysText,
  type BulkAction, type BulkField, type BulkPriceOperation, type BulkPricePreview, type BulkPriceRequest, type ChangedNight,
} from '@/lib/bulk-prices';
import { bulkPricesApi } from '@/lib/bulk-prices-api';

const toIso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const trDate = (iso: string) => iso.slice(0, 10).split('-').reverse().join('.');

export default function BulkPricesPage() {
  const toast = useToast();
  const { organizationId, hotels, membership, loading } = usePartner();
  const today = useMemo(() => toIso(new Date()), []);

  const [hotelIds, setHotelIds] = useState<string[]>([]);
  const [catalog, setCatalog] = useState<Record<string, { roomTypes: RoomType[]; ratePlans: RatePlan[] }>>({});
  const [roomTypeIds, setRoomTypeIds] = useState<string[]>([]);
  const [ratePlanIds, setRatePlanIds] = useState<string[]>([]);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [weekdays, setWeekdays] = useState<number[]>([1, 2, 3, 4, 5, 6, 7]);
  const [action, setAction] = useState<BulkAction>('PERCENT_UP');
  const [value, setValue] = useState('');
  const [rounding, setRounding] = useState<number>(0);
  const [shown, setShown] = useState<Partial<Record<BulkField, string>>>({});
  const [preview, setPreview] = useState<BulkPricePreview | null>(null);
  const [ops, setOps] = useState<BulkPriceOperation[]>([]);
  const [opsError, setOpsError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const { error, attempt, setError } = useFormError();

  const hotelName = useCallback((id: string) => hotels.find(h => h.id === id)?.name ?? 'Otel', [hotels]);

  const loadOps = useCallback(async (orgId: string) => {
    try {
      setOps((await bulkPricesApi.list(orgId)).data ?? []);
      setOpsError(null);
    } catch (e) {
      setOpsError(e);
    }
  }, []);

  useEffect(() => {
    if (!organizationId) return;
    let cancelled = false;
    void Promise.resolve().then(() => { if (!cancelled) return loadOps(organizationId); });
    return () => { cancelled = true; };
  }, [organizationId, loadOps]);

  // room types and rate plans of each chosen hotel (loaded once per hotel)
  useEffect(() => {
    const missing = hotelIds.filter(id => !catalog[id]);
    if (missing.length === 0) return;
    let cancelled = false;
    void Promise.all(missing.map(async id => {
      const [rt, rp] = await Promise.all([partnerApi.roomTypes(id), partnerApi.ratePlans(id)]);
      return [id, { roomTypes: (rt.data ?? []).filter(r => r.status === 'ACTIVE'), ratePlans: (rp.data ?? []).filter(p => p.status === 'ACTIVE') }] as const;
    })).then(list => {
      if (!cancelled) setCatalog(c => ({ ...c, ...Object.fromEntries(list) }));
    }).catch(e => { if (!cancelled) toast.error(partnerErrorMessage(e, 'Oda tipleri yüklenemedi')); });
    return () => { cancelled = true; };
  }, [hotelIds, catalog, toast]);

  const resetPreview = () => setPreview(null);
  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter(x => x !== id) : [...list, id]);

  const request = (): BulkPriceRequest | null => {
    const errs = bulkFormErrors({ hotelIds, from, to, weekdays, action, value }, today);
    setShown(errs);
    if (Object.keys(errs).length) { setError('Lütfen işaretli alanları düzeltin.'); return null; }
    const chosen = new Set(hotelIds);
    return {
      hotelIds,
      roomTypeIds: roomTypeIds.filter(id => hotelIds.some(h => catalog[h]?.roomTypes.some(r => r.id === id) && chosen.has(h))),
      ratePlanIds: ratePlanIds.filter(id => hotelIds.some(h => catalog[h]?.ratePlans.some(p => p.id === id) && chosen.has(h))),
      from, to, weekdays, action, value: parseBulkValue(value) ?? 0, rounding,
    };
  };

  async function run(kind: 'preview' | 'apply') {
    if (!organizationId || running.current) return;
    const body = request();
    if (!body) return;
    running.current = true;
    setBusy(true);
    try {
      if (kind === 'preview') {
        setPreview((await bulkPricesApi.preview(organizationId, body)).data ?? null);
        setError(null);
      } else {
        const op = (await bulkPricesApi.apply(organizationId, body)).data;
        toast.success(`${op?.changedRows ?? 0} fiyat değiştirildi. İsterseniz aşağıdan geri alabilirsiniz.`);
        setPreview(null);
        setError(null);
        await loadOps(organizationId);
      }
    } catch (e) {
      setError(partnerErrorMessage(e, kind === 'preview' ? 'Önizleme yapılamadı' : 'Fiyatlar değiştirilemedi'));
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  async function undo(op: BulkPriceOperation) {
    if (!organizationId || running.current) return;
    if (!window.confirm(`${operationText(op)} işlemini geri almak istiyor musunuz? ${op.changedRows} fiyat eski değerine döner.`)) return;
    running.current = true;
    setBusy(true);
    try {
      await bulkPricesApi.undo(organizationId, op.id);
      toast.success('Fiyatlar eski değerlerine döndü.');
      await loadOps(organizationId);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'BULK_PRICE_CHANGED_SINCE') {
        const nights = (e.body?.nights ?? []) as ChangedNight[];
        toast.error(changedNightsText(nights, hotelName));
      } else if (e instanceof ApiError && e.code === 'BULK_PRICE_ALREADY_UNDONE') {
        toast.error('Bu işlem zaten geri alınmış.');
        await loadOps(organizationId);
      } else {
        toast.error(partnerErrorMessage(e, 'Geri alınamadı'));
      }
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  if (loading) return <LoadingRows />;
  if (!organizationId || hotels.length === 0) {
    return <div className="space-y-space-md"><PageHeader title="Toplu fiyat" />
      <EmptyState icon="domain" title="Otel yok" description="Toplu fiyat için önce bir otel ekleyin." /></div>;
  }

  const valueSuffix = action.startsWith('PERCENT') ? '%' : '';
  const chosenRoomTypes = hotelIds.flatMap(h => (catalog[h]?.roomTypes ?? []).map(r => ({ hotelId: h, item: r })));
  const chosenPlans = hotelIds.flatMap(h => (catalog[h]?.ratePlans ?? []).map(p => ({ hotelId: h, item: p })));
  const multi = hotelIds.length > 1;

  return (
    <div className="space-y-space-md">
      <PageHeader title="Toplu fiyat"
        subtitle="Birden fazla otelin var olan fiyatlarını tek seferde değiştirin. Önce önizleyin, sonra uygulayın. Her işlemi, aynı geceler sonradan değişmediyse bütünüyle geri alabilirsiniz." />

      <Card className="p-3">
        <form noValidate onSubmit={e => { e.preventDefault(); void run('preview'); }} className="space-y-4">
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-on-surface">Oteller</legend>
            <div className="flex flex-wrap gap-2" {...(shown.hotels ? { 'aria-describedby': 'bp-hotels-err' } : {})}>
              {hotels.map(h => (
                <label key={h.id} className={cn('min-h-11 inline-flex items-center gap-2 rounded-lg border px-3 text-sm cursor-pointer active:bg-surface-container',
                  hotelIds.includes(h.id) ? 'border-primary bg-primary-fixed' : 'border-outline-variant')}>
                  <input type="checkbox" checked={hotelIds.includes(h.id)} aria-invalid={shown.hotels ? true : undefined}
                    onChange={() => { setHotelIds(l => toggle(l, h.id)); resetPreview(); }} />
                  {h.name}
                </label>
              ))}
            </div>
            {shown.hotels && <p id="bp-hotels-err" className="text-xs text-error">{shown.hotels}</p>}
          </fieldset>

          {chosenRoomTypes.length > 0 && (
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium text-on-surface">Oda tipleri <span className="font-normal text-on-surface-variant">(hiçbiri seçilmezse hepsi)</span></legend>
              <div className="flex flex-wrap gap-2">
                {chosenRoomTypes.map(({ hotelId, item }) => (
                  <label key={item.id} className="min-h-11 inline-flex items-center gap-2 rounded-lg border border-outline-variant px-3 text-sm cursor-pointer active:bg-surface-container">
                    <input type="checkbox" checked={roomTypeIds.includes(item.id)} onChange={() => { setRoomTypeIds(l => toggle(l, item.id)); resetPreview(); }} />
                    {multi ? `${hotelName(hotelId)}: ` : ''}{item.name}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          {chosenPlans.length > 0 && (
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium text-on-surface">Fiyat seçenekleri <span className="font-normal text-on-surface-variant">(hiçbiri seçilmezse hepsi)</span></legend>
              <div className="flex flex-wrap gap-2">
                {chosenPlans.map(({ hotelId, item }) => (
                  <label key={item.id} className="min-h-11 inline-flex items-center gap-2 rounded-lg border border-outline-variant px-3 text-sm cursor-pointer active:bg-surface-container">
                    <input type="checkbox" checked={ratePlanIds.includes(item.id)} onChange={() => { setRatePlanIds(l => toggle(l, item.id)); resetPreview(); }} />
                    {multi ? `${hotelName(hotelId)}: ` : ''}{item.name}
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <span className="text-[11px] font-medium text-on-surface-variant">Başlangıç</span>
              <DateField kind="travel" ariaLabel="Başlangıç" value={from} min={today} invalid={!!shown.from} errorId="bp-from-err"
                onChange={v => { setFrom(v); resetPreview(); }} />
              {shown.from && <span id="bp-from-err" className="text-xs text-error">{shown.from}</span>}
            </div>
            <div className="space-y-1">
              <span className="text-[11px] font-medium text-on-surface-variant">Bitiş (dahil)</span>
              <DateField kind="travel" ariaLabel="Bitiş" value={to} min={from || today} invalid={!!shown.to} errorId="bp-to-err"
                onChange={v => { setTo(v); resetPreview(); }} />
              {shown.to && <span id="bp-to-err" className="text-xs text-error">{shown.to}</span>}
            </div>
          </div>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-on-surface">Günler</legend>
            <div className="flex flex-wrap gap-2">
              {WEEKDAYS.map(d => (
                <label key={d.iso} title={d.long} className={cn('min-h-11 min-w-11 inline-flex items-center justify-center gap-1 rounded-lg border px-2 text-sm cursor-pointer active:bg-surface-container',
                  weekdays.includes(d.iso) ? 'border-primary bg-primary-fixed' : 'border-outline-variant')}>
                  <input type="checkbox" className="sr-only" aria-label={d.long} checked={weekdays.includes(d.iso)} aria-invalid={shown.weekdays ? true : undefined}
                    onChange={() => { setWeekdays(l => (l.includes(d.iso) ? l.filter(x => x !== d.iso) : [...l, d.iso].sort())); resetPreview(); }} />
                  {d.short}
                </label>
              ))}
            </div>
            {shown.weekdays && <p className="text-xs text-error">{shown.weekdays}</p>}
          </fieldset>

          <div className="grid gap-3 sm:grid-cols-3">
            <label className="space-y-1">
              <span className="text-[11px] font-medium text-on-surface-variant">İşlem</span>
              <select className={cn(inputClass, 'min-h-11')} value={action} onChange={e => { setAction(e.target.value as BulkAction); resetPreview(); }}>
                {(Object.keys(BULK_ACTION_LABEL) as BulkAction[]).map(a => <option key={a} value={a}>{BULK_ACTION_LABEL[a]}</option>)}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-medium text-on-surface-variant">Değer {valueSuffix && `(${valueSuffix})`}</span>
              <input className={cn(inputClass, 'min-h-11')} inputMode="decimal" value={value} placeholder={valueSuffix ? 'Örn. 10' : 'Örn. 1.250'}
                onChange={e => { setValue(e.target.value.replace(/[^\d.,]/g, '')); resetPreview(); }} {...fieldErrorProps('bp-value-err', shown.value)} />
              {shown.value && <span id="bp-value-err" className="text-xs text-error">{shown.value}</span>}
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-medium text-on-surface-variant">Yuvarlama</span>
              <select className={cn(inputClass, 'min-h-11')} value={rounding} onChange={e => { setRounding(Number(e.target.value)); resetPreview(); }}>
                {BULK_ROUNDINGS.map(r => <option key={r} value={r}>{ROUNDING_LABEL[r]}</option>)}
              </select>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" variant="secondary" icon="visibility" className="min-h-11" disabled={busy}>Önizle</Button>
            <Button type="button" icon="done_all" className="min-h-11" disabled={busy || !preview?.applicable} onClick={() => void run('apply')}>
              {busy ? 'Uygulanıyor' : 'Uygula'}
            </Button>
            <FormError message={error} attempt={attempt} className="text-sm text-error w-full" />
          </div>
        </form>
      </Card>

      {preview && (
        <Card className="p-3 space-y-2" data-testid="bulk-preview">
          <h2 className="font-medium text-on-surface">Önizleme</h2>
          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
            <div><dt className="text-xs text-on-surface-variant">Gece</dt><dd className="font-semibold">{preview.nights}</dd></div>
            <div><dt className="text-xs text-on-surface-variant">Değişecek fiyat</dt><dd className="font-semibold">{preview.rows - preview.unchanged}</dd></div>
            <div><dt className="text-xs text-on-surface-variant">Eski fiyat (en düşük - en yüksek)</dt><dd className="font-semibold">{rangeText(preview.oldMin, preview.oldMax)} {preview.currencies.join(', ')}</dd></div>
            <div><dt className="text-xs text-on-surface-variant">Yeni fiyat (en düşük - en yüksek)</dt><dd className="font-semibold">{rangeText(preview.newMin, preview.newMax)} {preview.currencies.join(', ')}</dd></div>
          </dl>
          {preview.warnings.length > 0 && (
            <ul className="space-y-1" role="status">
              {preview.warnings.map(w => <li key={w.code} className="text-sm text-on-surface"><StatusPill tone={preview.applicable ? 'warning' : 'error'}>Uyarı</StatusPill> {warningText(w)}</li>)}
            </ul>
          )}
        </Card>
      )}

      <Card className="p-3 space-y-2">
        <h2 className="font-medium text-on-surface">Son işlemler</h2>
        {opsError ? <p className="text-sm text-error">{sectionErrorMessage(opsError, membership?.roles, 'İşlemler yüklenemedi')}</p>
          : ops.length === 0 ? <p className="text-sm text-on-surface-variant">Henüz toplu fiyat işlemi yok.</p>
          : (
            <ul className="divide-y divide-outline-variant/50">
              {ops.map(op => (
                <li key={op.id} className="py-2 flex flex-wrap items-center gap-2">
                  <div className="flex-1 min-w-[220px] text-sm">
                    <div className="font-medium text-on-surface">{operationText(op)}</div>
                    <div className="text-xs text-on-surface-variant">
                      {trDate(op.from)} - {trDate(op.to)}, {weekdaysText(op.weekdays)}, {op.changedRows} fiyat, {op.hotelIds.map(hotelName).join(', ')}. Yapıldı: {trDate(op.createdAt)}
                    </div>
                  </div>
                  {op.undoneAt
                    ? <StatusPill tone="neutral">Geri alındı</StatusPill>
                    : <Button variant="ghost" icon="undo" className="min-h-11" disabled={busy} onClick={() => void undo(op)}>Geri al</Button>}
                </li>
              ))}
            </ul>
          )}
      </Card>
    </div>
  );
}
