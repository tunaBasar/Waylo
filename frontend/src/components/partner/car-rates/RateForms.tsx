'use client';

/**
 * D125 partner "Fiyatlar": the forms of the rate list. Only one of them is open at a time (the company found the many
 * empty forms under each other confusing); each keeps its errors inside the form (lib/form-errors).
 */
import { useId, useMemo, useState } from 'react';
import { ApiError } from '@/lib/api';
import { Button, Field, inputClass } from '@/components/partner/ui';
import { DateField } from '@/components/calendar/DateField';
import { FormError, fieldErrorProps, useFormError } from '@/lib/form-errors';
import {
  CATEGORY_LABEL, TRANSMISSION_LABEL, formatMoney, validateRateItem,
  type Category, type CategoryRate, type CategoryRateItem, type Transmission,
} from '@/lib/partner-car';
import {
  ROUNDINGS, bulkConflictText, bulkSummary, seasonErrorText, validateBulk, validateSeason,
  type BulkSeasonInput, type BulkSeasonItem, type RateSeason, type SeasonInput,
} from '@/lib/car-seasons';

export const rateTitle = (r: { category: Category; transmission: Transmission }) =>
  `${CATEGORY_LABEL[r.category]}, ${TRANSMISSION_LABEL[r.transmission].toLocaleLowerCase('tr-TR')}`;

function errorText(err: unknown, fallback: string): string {
  if (err instanceof ApiError) return seasonErrorText(err.code, err.message) ?? err.message ?? fallback;
  return err instanceof Error ? err.message : fallback;
}

function FormActions({ busy, submit, onCancel, children }: { busy: boolean; submit: string; onCancel: () => void; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end">
      {children}
      <Button type="button" variant="ghost" onClick={onCancel} disabled={busy}>Vazgeç</Button>
      <Button type="submit" icon="check" disabled={busy}>{busy ? 'Kaydediliyor' : submit}</Button>
    </div>
  );
}

// ── Rate (default daily price and conditions) ────────────────────────────────

const num = (raw: string): number | null => (raw.trim() === '' ? null : Number(raw));

export function RateForm({ initial, isNew, choices, onSave, onCancel, onDirty }: {
  initial: CategoryRateItem;
  isNew: boolean;
  /** Category and transmission pairs the branch has no rate for yet (new rates only). */
  choices: { category: Category; transmission: Transmission }[];
  onSave: (item: CategoryRateItem) => Promise<void>;
  onCancel: () => void;
  onDirty: (dirty: boolean) => void;
}) {
  const [item, setItem] = useState<CategoryRateItem>(initial);
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const { error, attempt, setError } = useFormError();
  const errs = tried ? validateRateItem(item) : {};
  const ids = useId();
  const set = (patch: Partial<CategoryRateItem>) => { setItem(i => ({ ...i, ...patch })); onDirty(true); };

  const numberField = (field: 'dailyRate' | 'depositAmount' | 'kmLimitPerDay' | 'extraKmFee' | 'minDriverAge' | 'minLicenseYears',
    label: string, min: string, step: string, hint?: string) => (
    <Field label={label} hint={hint} error={errs[field] ?? null}>
      <input className={inputClass} type="number" inputMode="decimal" min={min} step={step}
        value={item[field] ?? ''} {...fieldErrorProps(`${ids}-${field}`, errs[field])}
        onChange={e => set({ [field]: num(e.target.value) ?? (field === 'kmLimitPerDay' || field === 'extraKmFee' ? null : 0) } as Partial<CategoryRateItem>)} />
    </Field>
  );

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTried(true);
    const v = validateRateItem(item);
    if (Object.keys(v).length > 0) { setError('Lütfen işaretli alanları düzeltin.'); return; }
    setBusy(true);
    try {
      await onSave(item);
    } catch (err) {
      setError(errorText(err, 'Fiyat kaydedilemedi.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4 rounded-lg border border-primary/40 bg-primary-container/20 p-3 sm:p-4">
      {isNew ? (
        <Field label="Kategori ve vites">
          <select className={inputClass} value={`${item.category}~${item.transmission}`}
            onChange={e => { const [c, t] = e.target.value.split('~'); set({ category: c as Category, transmission: t as Transmission }); }}>
            {choices.map(c => <option key={`${c.category}~${c.transmission}`} value={`${c.category}~${c.transmission}`}>{rateTitle(c)}</option>)}
          </select>
        </Field>
      ) : (
        <p className="text-sm font-semibold text-on-surface">{rateTitle(item)}</p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {numberField('dailyRate', `Günlük fiyat (${item.currency})`, '0', '0.01', 'Sezon dışındaki günler')}
        {numberField('depositAmount', 'Depozito', '0', '0.01')}
        {numberField('kmLimitPerDay', 'Günlük km sınırı', '0', '1', 'Boş bırakırsanız sınırsız')}
        {numberField('extraKmFee', 'Ek km ücreti', '0', '0.01')}
        {numberField('minDriverAge', 'En düşük sürücü yaşı', '18', '1')}
        {numberField('minLicenseYears', 'En az ehliyet yılı', '0', '1')}
      </div>
      <FormError message={error} attempt={attempt} />
      <FormActions busy={busy} submit={isNew ? 'Fiyatı ekle' : 'Kaydet'} onCancel={onCancel} />
    </form>
  );
}

// ── One season of a rate ─────────────────────────────────────────────────────

export function SeasonForm({ rate, season, today, onSave, onDelete, onCancel, onDirty }: {
  rate: CategoryRate;
  season: RateSeason | null;
  today: string;
  onSave: (f: SeasonInput) => Promise<void>;
  onDelete: (() => Promise<void>) | null;
  onCancel: () => void;
  onDirty: (dirty: boolean) => void;
}) {
  const [f, setF] = useState<SeasonInput>(() => season
    ? { name: season.name ?? '', validFrom: season.validFrom, validTo: season.validTo, dailyRate: String(season.dailyRate).replace('.', ',') }
    : { name: '', validFrom: '', validTo: '', dailyRate: '' });
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const { error, attempt, setError } = useFormError();
  const errs = tried ? validateSeason(f, today) : {};
  const ids = useId();
  const set = (patch: Partial<SeasonInput>) => { setF(x => ({ ...x, ...patch })); onDirty(true); };

  async function run(action: () => Promise<void>, fallback: string) {
    setBusy(true);
    try { await action(); } catch (err) { setError(errorText(err, fallback)); } finally { setBusy(false); }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTried(true);
    if (Object.keys(validateSeason(f, today)).length > 0) { setError('Lütfen işaretli alanları düzeltin.'); return; }
    await run(() => onSave(f), 'Sezon kaydedilemedi.');
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4 rounded-lg border border-primary/40 bg-primary-container/20 p-3 sm:p-4">
      <p className="text-sm font-semibold text-on-surface">
        {season ? 'Sezonu düzenleyin' : 'Sezon fiyatı ekleyin'}
        <span className="block text-xs font-normal text-on-surface-variant">
          {rateTitle(rate)}. Sezon dışındaki günler {formatMoney(rate.dailyRate, rate.currency)} olarak kalır.
        </span>
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Sezon adı (isteğe bağlı)" hint="Örneğin Yaz veya Bayram" error={errs.name ?? null}>
          <input className={inputClass} maxLength={60} value={f.name} onChange={e => set({ name: e.target.value })}
            {...fieldErrorProps(`${ids}-name`, errs.name)} />
        </Field>
        <Field label={`Günlük fiyat (${rate.currency})`} error={errs.dailyRate ?? null}>
          <input className={inputClass} inputMode="decimal" value={f.dailyRate} placeholder="1500"
            onChange={e => set({ dailyRate: e.target.value })} {...fieldErrorProps(`${ids}-price`, errs.dailyRate)} />
        </Field>
        <Field label="Başlangıç" error={errs.validFrom ?? null}>
          <DateField kind="filter" ariaLabel="Sezon başlangıcı" value={f.validFrom} invalid={!!errs.validFrom}
            onChange={v => set({ validFrom: v, validTo: f.validTo && f.validTo < v ? v : f.validTo })} />
        </Field>
        <Field label="Bitiş (bu gün dahil)" error={errs.validTo ?? null}>
          <DateField kind="filter" ariaLabel="Sezon bitişi" value={f.validTo} min={f.validFrom || today} invalid={!!errs.validTo}
            onChange={v => set({ validTo: v })} />
        </Field>
      </div>
      <p className="text-xs text-on-surface-variant">Bir kiralama günü, alış saatinden başlayan 24 saattir ve başladığı takvim gününün fiyatını alır.</p>
      <FormError message={error} attempt={attempt} />
      <FormActions busy={busy} submit={season ? 'Kaydet' : 'Sezonu ekle'} onCancel={onCancel}>
        {onDelete && (
          <Button type="button" variant={confirmDelete ? 'danger' : 'ghost'} icon="delete" disabled={busy}
            className="sm:mr-auto"
            onClick={() => (confirmDelete ? run(onDelete, 'Sezon silinemedi.') : setConfirmDelete(true))}>
            {confirmDelete ? 'Silmeyi onaylayın' : 'Sezonu sil'}
          </Button>
        )}
      </FormActions>
    </form>
  );
}

// ── Bulk: one season for many rates, with preview ────────────────────────────

export function BulkSeasonForm({ branches, rates, today, preview, apply, onCancel, onDirty }: {
  branches: { id: string; name: string; city: string }[];
  rates: CategoryRate[];
  today: string;
  preview: (f: BulkSeasonInput) => Promise<BulkSeasonItem[]>;
  apply: (f: BulkSeasonInput) => Promise<void>;
  onCancel: () => void;
  onDirty: (dirty: boolean) => void;
}) {
  const [f, setF] = useState<BulkSeasonInput>({ scope: 'ALL', name: '', validFrom: '', validTo: '', action: 'PERCENT', value: '', rounding: 10 });
  const [items, setItems] = useState<BulkSeasonItem[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const { error, attempt, setError } = useFormError();
  const errs = tried ? validateBulk(f, today) : {};
  const ids = useId();
  // every change makes the shown preview stale: it is shown again before anything is stored
  const set = (patch: Partial<BulkSeasonInput>) => { setF(x => ({ ...x, ...patch })); setItems(null); onDirty(true); };
  const rateOf = useMemo(() => new Map(rates.map(r => [r.id, r])), [rates]);
  const branchName = (id: string) => branches.find(b => b.id === id)?.name ?? '';
  const summary = items ? bulkSummary(items) : null;

  async function run(action: () => Promise<void>, fallback: string) {
    setTried(true);
    if (Object.keys(validateBulk(f, today)).length > 0) { setError('Lütfen işaretli alanları düzeltin.'); return; }
    setBusy(true);
    try { await action(); } catch (err) { setError(errorText(err, fallback)); } finally { setBusy(false); }
  }

  const showPreview = () => run(async () => { setItems(await preview(f)); setError(null); }, 'Önizleme yüklenemedi.');

  return (
    <form onSubmit={e => { e.preventDefault(); if (items && summary?.conflicts === 0) void run(() => apply(f), 'Sezon uygulanamadı.'); else void showPreview(); }}
      noValidate className="space-y-4 rounded-xl border border-primary/40 bg-primary-container/20 p-3 sm:p-4">
      <div>
        <h2 className="text-base font-semibold text-on-surface">Tüm fiyatlara sezon uygulayın</h2>
        <p className="text-sm text-on-surface-variant">Aynı tarihler için her fiyata bir sezon eklenir. Önce önizlemeyi görürsünüz, onaylamadan hiçbir şey kaydedilmez.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Hangi fiyatlar">
          <select className={inputClass} value={f.scope} onChange={e => set({ scope: e.target.value })}>
            <option value="ALL">Tüm şubeler</option>
            {branches.map(b => <option key={b.id} value={b.id}>{b.name} ({b.city})</option>)}
          </select>
        </Field>
        <Field label="Sezon adı (isteğe bağlı)" error={errs.name ?? null}>
          <input className={inputClass} maxLength={60} value={f.name} onChange={e => set({ name: e.target.value })}
            {...fieldErrorProps(`${ids}-name`, errs.name)} />
        </Field>
        <Field label="Başlangıç" error={errs.validFrom ?? null}>
          <DateField kind="filter" ariaLabel="Sezon başlangıcı" value={f.validFrom} invalid={!!errs.validFrom}
            onChange={v => set({ validFrom: v, validTo: f.validTo && f.validTo < v ? v : f.validTo })} />
        </Field>
        <Field label="Bitiş (bu gün dahil)" error={errs.validTo ?? null}>
          <DateField kind="filter" ariaLabel="Sezon bitişi" value={f.validTo} min={f.validFrom || today} invalid={!!errs.validTo}
            onChange={v => set({ validTo: v })} />
        </Field>
      </div>
      <fieldset className="space-y-3">
        <legend className="text-xs font-medium text-on-surface-variant">Sezon fiyatı</legend>
        <div className="grid grid-cols-2 gap-2" role="radiogroup">
          {([['PERCENT', 'Yüzde değişim'], ['PRICE', 'Tek fiyat']] as const).map(([value, label]) => (
            <label key={value} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-[10px] border px-3 text-sm active:scale-[0.98] ${f.action === value ? 'border-primary bg-surface-container-lowest font-semibold text-primary' : 'border-outline-variant text-on-surface'}`}>
              <input type="radio" name={`${ids}-action`} value={value} checked={f.action === value} className="accent-primary"
                onChange={() => set({ action: value, value: '' })} />
              {label}
            </label>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={f.action === 'PERCENT' ? 'Değişim (%)' : 'Günlük fiyat'} error={errs.value ?? null}
            hint={f.action === 'PERCENT' ? 'Örneğin 25 (yüzde 25 zam) veya -10 (yüzde 10 indirim)' : 'Her fiyat bu tutar olur'}>
            <input className={inputClass} inputMode="decimal" value={f.value} placeholder={f.action === 'PERCENT' ? '25' : '1500'}
              onChange={e => set({ value: e.target.value })} {...fieldErrorProps(`${ids}-value`, errs.value)} />
          </Field>
          {f.action === 'PERCENT' && (
            <Field label="Yuvarlama">
              <select className={inputClass} value={f.rounding} onChange={e => set({ rounding: Number(e.target.value) as BulkSeasonInput['rounding'] })}>
                {ROUNDINGS.map(r => <option key={r} value={r}>{r === 1 ? 'Tam liraya' : `${r} liranın katına`}</option>)}
              </select>
            </Field>
          )}
        </div>
      </fieldset>

      {items && summary && (
        <div className="space-y-2" aria-live="polite">
          <p className="text-sm font-semibold text-on-surface">
            Önizleme: {summary.ok} fiyat{summary.conflicts > 0 ? `, ${summary.conflicts} çakışma` : ''}
          </p>
          <ul className="divide-y divide-outline-variant rounded-lg border border-outline-variant bg-surface-container-lowest">
            {items.map(i => {
              const r = rateOf.get(i.rateId);
              const conflict = bulkConflictText(i);
              return (
                <li key={i.rateId} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-3 py-2 text-sm">
                  <span className="min-w-0">
                    <span className="font-medium text-on-surface">{rateTitle(r ?? { category: i.category as Category, transmission: i.transmission as Transmission })}</span>
                    <span className="block text-xs text-on-surface-variant">{branchName(i.branchId)}</span>
                  </span>
                  {conflict
                    ? <span className="text-xs font-medium text-error">{conflict}</span>
                    : <span className="num text-on-surface-variant">{formatMoney(i.currentDailyRate, i.currency)} <span aria-hidden="true">›</span><span className="sr-only">yerine</span> <span className="num-strong text-on-surface">{formatMoney(i.newDailyRate, i.currency)}</span></span>}
                </li>
              );
            })}
          </ul>
          {summary.conflicts > 0 && (
            <p className="text-sm text-error">Çakışan fiyatlar varken hiçbir sezon kaydedilmez. Tarihleri değiştirin veya şube seçin.</p>
          )}
        </div>
      )}
      <FormError message={error} attempt={attempt} />
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="ghost" onClick={onCancel} disabled={busy}>Vazgeç</Button>
        {items && summary?.conflicts === 0 ? (
          <Button type="submit" icon="check" disabled={busy}>{busy ? 'Uygulanıyor' : `${summary.ok} fiyata uygula`}</Button>
        ) : (
          <Button type="submit" variant={items ? 'secondary' : 'primary'} icon="visibility" disabled={busy}>{busy ? 'Hesaplanıyor' : 'Önizle'}</Button>
        )}
      </div>
    </form>
  );
}
