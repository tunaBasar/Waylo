'use client';

import { sortRoomTypes } from '@/lib/room-type-order';
import { DateField } from '@/components/calendar/DateField';

/**
 * "Otomatik takvim": rolling stock rule per room type and price rules per room type x rate plan.
 * Rules open future dates automatically every night. Days a partner typed by hand ("Elle") are never changed.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useToast } from '@/components/Toast';
import { usePartner } from '@/lib/partner-context';
import { useSingleFlight } from '@/lib/use-single-flight';
import { AMOUNT_ERROR, formatTrAmountInput, parseTrAmount } from '@/lib/amount';
import { automationErrorMessage, deriveOccupancyPrices, rateCountReason, summaryMessage, visibleFormErrors } from '@/lib/automation';
import {
  partnerApi,
  sectionErrorMessage,
  type AutomationOverview,
  type InventoryRule,
  type IsoDate,
  type RatePlan,
  type RateRule,
  type RateRuleRequest,
  type RoomType,
} from '@/lib/partner';
import { Button, DataTable, EmptyState, Field, LoadingRows, NeedsHotel, PageHeader, Section, StatusChip, inputClass } from '@/components/partner/ui';

const HORIZONS = [90, 180, 365, 730];

function isoToday(): IsoDate {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function addDaysIso(iso: IsoDate, n: number): IsoDate {
  const [y, m, d] = iso.split('-').map(Number);
  const x = new Date(y, m - 1, d + n);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}

/** yyyy-MM-dd to dd.MM.yyyy */
function trDate(iso: IsoDate): string {
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}`;
}

const money = (n: number, currency: string) => `${formatTrAmountInput(n)} ${currency === 'TRY' ? 'TL' : currency}`;

interface RuleForm {
  id: string | null;
  version: number | null;
  roomTypeId: string;
  ratePlanId: string;
  name: string;
  season: boolean;
  validFrom: string;
  validTo: string;
  baseOccupancy: string;
  baseAmount: string;
  weekendBaseAmount: string;
  extraPersonAmount: string;
  reducedPersonAmount: string;
  active: boolean;
}

function emptyForm(roomType: RoomType, ratePlanId: string): RuleForm {
  return {
    id: null, version: null, roomTypeId: roomType.id, ratePlanId, name: '', season: false, validFrom: '', validTo: '',
    baseOccupancy: String(Math.min(2, roomType.maxOccupancy)), baseAmount: '', weekendBaseAmount: '',
    extraPersonAmount: '0', reducedPersonAmount: '0', active: true,
  };
}

function formFromRule(r: RateRule): RuleForm {
  return {
    id: r.id, version: r.version, roomTypeId: r.roomTypeId, ratePlanId: r.ratePlanId, name: r.name,
    season: r.validFrom != null, validFrom: r.validFrom ?? '', validTo: r.validTo ?? '',
    baseOccupancy: String(r.baseOccupancy), baseAmount: formatTrAmountInput(r.baseAmount),
    weekendBaseAmount: r.weekendBaseAmount != null ? formatTrAmountInput(r.weekendBaseAmount) : '',
    extraPersonAmount: formatTrAmountInput(r.extraPersonAmount), reducedPersonAmount: formatTrAmountInput(r.reducedPersonAmount),
    active: r.active,
  };
}

/** Zero is allowed for the per-person amounts, parseTrAmount rejects it. */
function parseOptionalZero(raw: string): number | null {
  if (/^\s*0+([.,]0+)?\s*$/.test(raw)) return 0;
  return parseTrAmount(raw);
}

export default function AutomationPage() {
  const toast = useToast();
  const run = useSingleFlight();
  const { membership, hotelId, loading: workspaceLoading } = usePartner();
  const today = useMemo(() => isoToday(), []);

  const [roomTypes, setRoomTypes] = useState<RoomType[]>([]);
  const [ratePlans, setRatePlans] = useState<RatePlan[]>([]);
  const [overview, setOverview] = useState<AutomationOverview | null>(null);
  const [currency, setCurrency] = useState('TRY');
  const [hotelCurrency, setHotelCurrency] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ err: unknown } | null>(null);

  const [stockDrafts, setStockDrafts] = useState<Record<string, { allotment: string; horizon: number; active: boolean }>>({});
  const [form, setFormState] = useState<RuleForm | null>(null);
  // Fields the user edited in the open rule form (errors show only for these, or for all after a save attempt).
  const [touched, setTouched] = useState<ReadonlySet<string>>(new Set());
  const [submitted, setSubmitted] = useState(false);
  const setForm = (next: RuleForm | null) => {
    if (next === null || form === null || next.roomTypeId !== form.roomTypeId || next.id !== form.id) {
      setTouched(new Set());
      setSubmitted(false);
    } else {
      const changed = (Object.keys(next) as (keyof RuleForm)[]).filter(k => next[k] !== form[k]);
      const field: Record<string, string> = { name: 'name', validFrom: 'dates', validTo: 'dates', season: 'dates',
        baseOccupancy: 'baseOcc', baseAmount: 'base', weekendBaseAmount: 'weekend', extraPersonAmount: 'extra',
        reducedPersonAmount: 'reduced' };
      if (changed.length > 0) setTouched(prev => new Set([...prev, ...changed.map(k => field[k] ?? k)]));
    }
    setFormState(next);
  };
  const [resetOpen, setResetOpen] = useState(false);
  const [resetRoomType, setResetRoomType] = useState('');
  const [resetFrom, setResetFrom] = useState<IsoDate>(today);
  const [resetTo, setResetTo] = useState<IsoDate>(addDaysIso(today, 365));

  const load = useCallback(async (hid: string) => {
    try {
      const [rt, rp, ov, cur] = await Promise.all([
        partnerApi.roomTypes(hid), partnerApi.ratePlans(hid), partnerApi.automation(hid), partnerApi.rateCurrency(hid),
      ]);
      const types = sortRoomTypes((rt.data ?? []).filter(r => r.status === 'ACTIVE'));
      setRoomTypes(types);
      setRatePlans((rp.data ?? []).filter(p => p.status === 'ACTIVE'));
      setOverview(ov.data ?? { inventoryRules: [], rateRules: [], coverage: [] });
      setHotelCurrency(cur.data?.currency ?? ov.data?.rateRules?.[0]?.currency ?? null);
      setStockDrafts({});
      setError(null);
    } catch (e) {
      setError({ err: e });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!hotelId) return;
    let cancelled = false;
    void Promise.resolve().then(() => { if (!cancelled) return load(hotelId); });
    return () => { cancelled = true; };
  }, [hotelId, load]);

  const ruleFor = (roomTypeId: string): InventoryRule | undefined =>
    overview?.inventoryRules.find(r => r.roomTypeId === roomTypeId);
  const coverageFor = (roomTypeId: string) => overview?.coverage.find(c => c.roomTypeId === roomTypeId);
  const draftFor = (rt: RoomType) => {
    const rule = ruleFor(rt.id);
    return stockDrafts[rt.id] ?? {
      allotment: rule ? String(rule.defaultAllotment) : '',
      horizon: rule?.horizonDays ?? 365,
      active: rule?.active ?? true,
    };
  };
  const setDraft = (rt: RoomType, patch: Partial<{ allotment: string; horizon: number; active: boolean }>) =>
    setStockDrafts(d => ({ ...d, [rt.id]: { ...draftFor(rt), ...patch } }));

  async function saveStock(rt: RoomType) {
    if (!hotelId) return;
    const draft = draftFor(rt);
    const n = Number(draft.allotment);
    if (draft.allotment === '' || !Number.isInteger(n) || n < 0 || n > 10000) {
      toast.error('Günlük oda sayısı 0-10000 arası tam sayı olmalı');
      return;
    }
    await run(`stock:${rt.id}`, async () => {
      try {
        const res = await partnerApi.saveInventoryRule(hotelId, rt.id, {
          defaultAllotment: n, horizonDays: draft.horizon, active: draft.active, expectedVersion: ruleFor(rt.id)?.version ?? null,
        });
        toast.success(`Stok kuralı kaydedildi. ${res.data ? summaryMessage(res.data.summary) : ''}`.trim());
      } catch (e) {
        toast.error(automationErrorMessage(e, 'Stok kuralı kaydedilemedi'));
      }
      await load(hotelId);
    });
  }

  // ---- rate rule form ----

  const formRoomType = form ? roomTypes.find(r => r.id === form.roomTypeId) ?? null : null;
  const parsed = useMemo(() => {
    if (!form) return null;
    return {
      base: parseTrAmount(form.baseAmount),
      weekend: form.weekendBaseAmount.trim() === '' ? null : parseTrAmount(form.weekendBaseAmount),
      extra: parseOptionalZero(form.extraPersonAmount),
      reduced: parseOptionalZero(form.reducedPersonAmount),
      baseOcc: Number(form.baseOccupancy),
    };
  }, [form]);

  const formErrors = useMemo(() => {
    if (!form || !parsed || !formRoomType) return {} as Record<string, string>;
    const e: Record<string, string> = {};
    if (!form.name.trim()) e.name = 'Kural adı gerekli';
    if (parsed.base == null) e.base = AMOUNT_ERROR;
    if (form.weekendBaseAmount.trim() !== '' && parsed.weekend == null) e.weekend = AMOUNT_ERROR;
    if (parsed.extra == null) e.extra = AMOUNT_ERROR;
    if (parsed.reduced == null) e.reduced = AMOUNT_ERROR;
    if (!Number.isInteger(parsed.baseOcc) || parsed.baseOcc < 1 || parsed.baseOcc > formRoomType.maxOccupancy) {
      e.baseOcc = `1-${formRoomType.maxOccupancy} arası olmalı`;
    }
    if (form.season) {
      if (!form.validFrom || !form.validTo) e.dates = 'Başlangıç ve bitiş tarihi gerekli';
      else if (form.validTo < form.validFrom) e.dates = 'Bitiş tarihi başlangıçtan önce olamaz';
    }
    return e;
  }, [form, parsed, formRoomType]);

  const derived = useMemo(() => {
    if (!form || !parsed || !formRoomType || parsed.base == null || formErrors.baseOcc) return null;
    const input = {
      maxOccupancy: formRoomType.maxOccupancy, baseOccupancy: parsed.baseOcc, baseAmount: parsed.base,
      weekendBaseAmount: parsed.weekend, extraPersonAmount: parsed.extra ?? 0, reducedPersonAmount: parsed.reduced ?? 0,
    };
    return { weekday: deriveOccupancyPrices(input), weekend: parsed.weekend != null ? deriveOccupancyPrices(input, true) : null };
  }, [form, parsed, formRoomType, formErrors.baseOcc]);

  const shownErrors = visibleFormErrors(formErrors, touched, submitted);

  const effectiveCurrency = hotelCurrency ?? currency;

  async function saveRule() {
    setSubmitted(true);
    if (!hotelId || !form || !parsed || Object.keys(formErrors).length > 0 || parsed.base == null) return;
    const body: RateRuleRequest = {
      roomTypeId: form.roomTypeId, ratePlanId: form.ratePlanId, name: form.name.trim(),
      validFrom: form.season ? form.validFrom : null, validTo: form.season ? form.validTo : null,
      currency: effectiveCurrency, baseOccupancy: parsed.baseOcc, baseAmount: parsed.base,
      weekendBaseAmount: parsed.weekend, extraPersonAmount: parsed.extra ?? 0, reducedPersonAmount: parsed.reduced ?? 0,
      active: form.active, expectedVersion: form.version,
    };
    await run('rule:save', async () => {
      try {
        const res = form.id ? await partnerApi.updateRateRule(hotelId, form.id, body) : await partnerApi.createRateRule(hotelId, body);
        toast.success(`Fiyat kuralı kaydedildi. ${res.data ? summaryMessage(res.data.summary) : ''} ${res.data ? rateCountReason(res.data.summary.ratesCreated, formRoomType?.maxOccupancy) ?? '' : ''}`.trim());
        setForm(null);
      } catch (e) {
        toast.error(automationErrorMessage(e, 'Fiyat kuralı kaydedilemedi'));
      }
      await load(hotelId);
    });
  }

  async function deleteRule(rule: RateRule) {
    if (!hotelId || !window.confirm(`"${rule.name}" kuralı silinsin mi? Oluşturulmuş fiyatlar silinmez.`)) return;
    await run(`rule:del:${rule.id}`, async () => {
      try {
        await partnerApi.deleteRateRule(hotelId, rule.id);
        toast.success('Kural silindi. Daha önce oluşturulan fiyatlar korundu');
      } catch (e) {
        toast.error(automationErrorMessage(e, 'Kural silinemedi'));
      }
      await load(hotelId);
    });
  }

  async function applyNow() {
    if (!hotelId) return;
    await run('apply', async () => {
      try {
        const res = await partnerApi.applyAutomation(hotelId);
        toast.success(res.data ? summaryMessage(res.data) : 'Uygulandı');
      } catch (e) {
        toast.error(automationErrorMessage(e, 'Uygulanamadı'));
      }
      await load(hotelId);
    });
  }

  async function resetToRules() {
    if (!hotelId) return;
    if (resetFrom < today || resetTo < resetFrom) {
      toast.error(automationErrorMessage({ code: 'INVALID_DATE_RANGE' }, ''));
      return;
    }
    const scope = resetRoomType ? roomTypes.find(r => r.id === resetRoomType)?.name ?? 'seçili oda tipi' : 'tüm oda tipleri';
    if (!window.confirm(`${trDate(resetFrom)} - ${trDate(resetTo)} aralığındaki (${scope}) elle girilen satışa açık oda sayısı, satış kapatma ve fiyatlar kurallara göre yeniden yazılacak. Emin misiniz?`)) return;
    await run('reset', async () => {
      try {
        const res = await partnerApi.resetAutomation(hotelId, { roomTypeId: resetRoomType || null, from: resetFrom, to: resetTo });
        toast.success(res.data ? summaryMessage(res.data) : 'Kurala döndürüldü');
        setResetOpen(false);
      } catch (e) {
        toast.error(automationErrorMessage(e, 'Kurala döndürülemedi'));
      }
      await load(hotelId);
    });
  }

  // ---- render ----

  if (workspaceLoading) return <LoadingRows />;
  if (!hotelId) return <NeedsHotel />;
  if (loading) return <LoadingRows />;
  if (error) return <EmptyState icon="error" title="Yüklenemedi" description={sectionErrorMessage(error.err, membership?.roles, 'Otomatik takvim yüklenemedi')} />;
  if (roomTypes.length === 0) {
    return <EmptyState icon="bed" title="Aktif oda tipi yok" description="Otomatik takvim için önce Oda tipleri sayfasından bir oda tipi tanımlayın." />;
  }

  return (
    <div className="space-y-space-lg">
      <PageHeader
        title="Otomatik takvim"
        subtitle="Kurallar her gece ileri tarihleri kendiliğinden açar. Takvimde elle girdiğiniz günler (Elle) kurallarla değişmez."
        actions={
          <>
            <Button variant="secondary" icon="restart_alt" aria-expanded={resetOpen} onClick={() => setResetOpen(o => !o)}>Elle değişiklikleri kurala döndür</Button>
            <Button icon="autorenew" onClick={() => void applyNow()}>Şimdi uygula</Button>
          </>
        }
      />

      {resetOpen && (
        <Section title="Kurala döndür" description="Seçilen günlerde elle girilen satışa açık oda sayısı ve fiyatlar kurala göre yeniden yazılır. Odalar servis dışı sayısı korunur. En fazla 730 gün."
          bodyClassName="flex flex-wrap items-end gap-3">
          <Field label="Oda tipi">
            <select className={inputClass} value={resetRoomType} onChange={e => setResetRoomType(e.target.value)}>
              <option value="">Tüm oda tipleri</option>
              {roomTypes.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </Field>
          <Field label="Başlangıç">
            <DateField kind="travel" ariaLabel="Başlangıç" min={today} value={resetFrom} onChange={setResetFrom} />
          </Field>
          <Field label="Bitiş">
            <DateField kind="travel" ariaLabel="Bitiş" min={resetFrom || undefined} value={resetTo} onChange={setResetTo} />
          </Field>
          <Button variant="danger" icon="restart_alt" onClick={() => void resetToRules()}>Kurala döndür</Button>
        </Section>
      )}

      {roomTypes.map(rt => {
        const draft = draftFor(rt);
        const cov = coverageFor(rt.id);
        const rules = (overview?.rateRules ?? []).filter(r => r.roomTypeId === rt.id);
        return (
          <Section key={rt.id} id={`automation-${rt.id}`} title={rt.name} description={`${rt.code}, en fazla ${rt.maxOccupancy} kişi`}
            bodyClassName="space-y-5">
            <div className="space-y-2">
              <h3 className="text-sm font-medium text-on-surface">Stok kuralı</h3>
              <div className="flex flex-wrap items-end gap-3">
                <Field label="Günlük oda sayısı">
                  <input className={`${inputClass} w-28`} inputMode="numeric" value={draft.allotment} placeholder="Örn. 5"
                    onChange={e => setDraft(rt, { allotment: e.target.value.replace(/\D/g, '') })} />
                </Field>
                <Field label="Kaç gün ileri açık">
                  <select className={`${inputClass} w-32`} value={draft.horizon} onChange={e => setDraft(rt, { horizon: Number(e.target.value) })}>
                    {(HORIZONS.includes(draft.horizon) ? HORIZONS : [...HORIZONS, draft.horizon].sort((a, b) => a - b))
                      .map(h => <option key={h} value={h}>{h} gün</option>)}
                  </select>
                </Field>
                <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                  <input type="checkbox" className="h-5 w-5 accent-primary" checked={draft.active} onChange={e => setDraft(rt, { active: e.target.checked })} />
                  Aktif
                </label>
                <Button variant="secondary" icon="save" onClick={() => void saveStock(rt)}>Kaydet</Button>
              </div>
              <p className="text-xs text-on-surface-variant">
                {cov?.inventoryUntil ? `Stok ${trDate(cov.inventoryUntil)} tarihine kadar açık` : 'Henüz stok açılmadı'}
                {cov?.ratesUntil ? `, fiyat ${trDate(cov.ratesUntil)} tarihine kadar açık` : ''}
              </p>
            </div>

            <div className="space-y-2 border-t border-outline-variant pt-4">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-medium text-on-surface">Fiyat kuralları</h3>
                <Button variant="secondary" icon="add" disabled={ratePlans.length === 0}
                  onClick={() => setForm(emptyForm(rt, ratePlans[0]?.id ?? ''))}>Kural ekle</Button>
              </div>
              {ratePlans.length === 0 && <p className="text-xs text-on-surface-variant">Fiyat kuralı için Fiyat seçenekleri sayfasından aktif bir seçenek ekleyin.</p>}
              {rules.length === 0 ? (
                <p className="text-sm text-on-surface-variant">Bu oda tipi için fiyat kuralı yok.</p>
              ) : (
                <DataTable<RateRule>
                  caption={`${rt.name} fiyat kuralları`}
                  rows={rules}
                  rowKey={r => r.id}
                  columns={[
                    {
                      key: 'name', header: 'Ad', primary: true,
                      cell: r => <span className="inline-flex flex-wrap items-center gap-2 font-medium">{r.name} {!r.active && <StatusChip tone="neutral">Pasif</StatusChip>}</span>,
                    },
                    { key: 'plan', header: 'Plan', cell: r => ratePlans.find(p => p.id === r.ratePlanId)?.name ?? '-' },
                    { key: 'dates', header: 'Tarih', cell: r => <span className="num">{r.validFrom && r.validTo ? `${trDate(r.validFrom)} - ${trDate(r.validTo)}` : 'Her zaman'}</span> },
                    { key: 'base', header: 'Temel fiyat', numeric: true, cell: r => <span className="num">{r.baseOccupancy} kişi: {money(r.baseAmount, r.currency)}</span> },
                    { key: 'weekend', header: 'Hafta sonu', numeric: true, cell: r => <span className="num">{r.weekendBaseAmount != null ? money(r.weekendBaseAmount, r.currency) : '-'}</span> },
                  ]}
                  actions={r => (
                    <>
                      <Button variant="ghost" icon="edit" onClick={() => setForm(formFromRule(r))}>Düzenle</Button>
                      <Button variant="ghost" icon="delete" onClick={() => void deleteRule(r)}>Sil</Button>
                    </>
                  )}
                />
              )}

              {form && form.roomTypeId === rt.id && (
                <div className="space-y-3 rounded-lg border border-primary/40 p-3 lg:p-4">
                  <h4 className="text-sm font-semibold text-on-surface">{form.id ? 'Kuralı düzenle' : 'Yeni fiyat kuralı'}</h4>
                  <div className="grid gap-3 md:grid-cols-3">
                    <Field label="Kural adı" error={shownErrors.name}>
                      <input className={inputClass} maxLength={80} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
                    </Field>
                    <Field label="Fiyat seçeneği">
                      <select className={inputClass} value={form.ratePlanId} disabled={form.id != null}
                        onChange={e => setForm({ ...form, ratePlanId: e.target.value })}>
                        {ratePlans.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                      </select>
                    </Field>
                    <Field label="Para birimi" hint={hotelCurrency ? 'Otelin para birimi' : 'İlk fiyattan sonra değiştirilemez'}>
                      <select className={inputClass} value={effectiveCurrency} disabled={hotelCurrency != null} onChange={e => setCurrency(e.target.value)}>
                        {['TRY', 'EUR', 'USD', 'GBP'].map(c => <option key={c} value={c}>{c}</option>)}
                      </select>
                    </Field>
                    <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm md:col-span-3">
                      <input type="checkbox" className="h-5 w-5 accent-primary" checked={form.season} onChange={e => setForm({ ...form, season: e.target.checked })} />
                      Sezon (belirli tarih aralığı). Kapalıysa kural her zaman geçerlidir.
                    </label>
                    {form.season && (
                      <>
                        <Field label="Başlangıç" error={shownErrors.dates}>
                          <DateField kind="filter" ariaLabel="Başlangıç" value={form.validFrom} onChange={v => setForm({ ...form, validFrom: v })} />
                        </Field>
                        <Field label="Bitiş">
                          <DateField kind="filter" ariaLabel="Bitiş" value={form.validTo} onChange={v => setForm({ ...form, validTo: v })} min={form.validFrom || undefined} />
                        </Field>
                        <div />
                      </>
                    )}
                    <Field label="Temel kişi sayısı" error={shownErrors.baseOcc}>
                      <input className={inputClass} inputMode="numeric" value={form.baseOccupancy}
                        onChange={e => setForm({ ...form, baseOccupancy: e.target.value.replace(/\D/g, '') })} />
                    </Field>
                    <Field label="Temel fiyat" error={shownErrors.base}>
                      <input className={inputClass} inputMode="decimal" value={form.baseAmount} placeholder="4.000,00"
                        onChange={e => setForm({ ...form, baseAmount: e.target.value.replace(/[^\d.,]/g, '') })} />
                    </Field>
                    <Field label="Hafta sonu fiyatı (Cuma, Cumartesi)" hint="Boş bırakırsanız temel fiyat kullanılır" error={shownErrors.weekend}>
                      <input className={inputClass} inputMode="decimal" value={form.weekendBaseAmount}
                        onChange={e => setForm({ ...form, weekendBaseAmount: e.target.value.replace(/[^\d.,]/g, '') })} />
                    </Field>
                    <Field label="Fazla kişi başına ekle" error={shownErrors.extra}>
                      <input className={inputClass} inputMode="decimal" value={form.extraPersonAmount}
                        onChange={e => setForm({ ...form, extraPersonAmount: e.target.value.replace(/[^\d.,]/g, '') })} />
                    </Field>
                    <Field label="Eksik kişi başına indir" error={shownErrors.reduced}>
                      <input className={inputClass} inputMode="decimal" value={form.reducedPersonAmount}
                        onChange={e => setForm({ ...form, reducedPersonAmount: e.target.value.replace(/[^\d.,]/g, '') })} />
                    </Field>
                    <label className="flex min-h-11 cursor-pointer items-center gap-2 self-end text-sm">
                      <input type="checkbox" className="h-5 w-5 accent-primary" checked={form.active} onChange={e => setForm({ ...form, active: e.target.checked })} />
                      Aktif
                    </label>
                  </div>

                  {derived && (
                    <div className="text-sm space-y-1" data-testid="derived-prices">
                      <p>
                        {derived.weekend ? 'Hafta içi: ' : ''}
                        {derived.weekday.prices.map(p => `${p.occupancy} kişi ${money(p.amount, effectiveCurrency)}`).join(' \u00b7 ') || 'Fiyat yok'}
                      </p>
                      {derived.weekend && (
                        <p>Hafta sonu: {derived.weekend.prices.map(p => `${p.occupancy} kişi ${money(p.amount, effectiveCurrency)}`).join(' \u00b7 ') || 'Fiyat yok'}</p>
                      )}
                      {(() => {
                        const missing = [...new Set([...derived.weekday.unpriced, ...(derived.weekend?.unpriced ?? [])])].sort((a, b) => a - b);
                        return missing.length > 0 ? (
                          <p className="text-error" role="alert">
                            Uyarı: {missing.join(', ')} kişilik konaklamalar için fiyat oluşturulmaz (tutar sıfır veya negatif).
                          </p>
                        ) : null;
                      })()}
                    </div>
                  )}

                  <div className="flex flex-wrap justify-end gap-2 border-t border-outline-variant pt-3">
                    <Button variant="ghost" onClick={() => setForm(null)}>Vazgeç</Button>
                    <Button icon="save" disabled={!form.ratePlanId} onClick={() => void saveRule()}>Kaydet ve uygula</Button>
                  </div>
                </div>
              )}
            </div>
          </Section>
        );
      })}
    </div>
  );
}
