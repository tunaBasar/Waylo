'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ApiError } from '@/lib/api';
import { Button, Field, Section, inputClass } from '@/components/partner/ui';
import { FormError, fieldErrorProps, useFormError } from '@/lib/form-errors';
import {
  CHARGE_LABEL, CHARGES_NOTICE, CONDITION_LABEL, DEPOSIT_NOTICE, MAX_RETURN_PHOTOS, chargesTotal, depositAfterReturnText, extraKmAmount, fuelLabel,
  fuelShortText, kmSummary, lateMinutes, lateText,
  returnErrorText, returnFormErrors, type ChargeType, type ReturnCondition, type ReturnDetail,
} from '@/lib/car-return';
import type { ReturnPhoto, ReturnRequest } from '@/lib/car-return-api';
import { FuelSteps } from '@/components/partner/car/FuelSteps';

const CHARGE_TYPES = Object.keys(CHARGE_LABEL) as ChargeType[];

function localNow(): string {
  const d = new Date();
  d.setSeconds(0, 0);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function money(n: number, currency: string) {
  return new Intl.NumberFormat('tr-TR', { style: 'currency', currency }).format(n);
}

/**
 * DECISIONS-3112 1.3 and 1.7: "Dönüşü kaydet", phone first. Camera input for photos, fuel in eighths, km with the allowed km
 * and the extra km fee of the rental, a summary step before saving. Used by the company and (with a reason) by operations.
 */
export function ReturnForm({ detail, upload, submit, withReason, onSaved }: {
  detail: ReturnDetail;
  upload: (file: File) => Promise<ReturnPhoto>;
  submit: (body: ReturnRequest) => Promise<ReturnDetail>;
  withReason?: boolean;
  onSaved: (d: ReturnDetail) => void;
}) {
  const f = detail.facts;
  const prev = detail.current;
  const [returnedAt, setReturnedAt] = useState(localNow);
  const [pickupOdometer, setPickupOdometer] = useState(String(prev?.pickupOdometer ?? f.pickupOdometer ?? ''));
  const [returnOdometer, setReturnOdometer] = useState(prev?.returnOdometer != null ? String(prev.returnOdometer) : '');
  const [pickupFuel, setPickupFuel] = useState<number | null>(prev?.pickupFuel ?? f.pickupFuel ?? null);
  const [returnFuel, setReturnFuel] = useState<number | null>(prev?.returnFuel ?? null);
  const [condition, setCondition] = useState<ReturnCondition | ''>(prev?.condition ?? '');
  const [note, setNote] = useState(prev?.note ?? '');
  const [photos, setPhotos] = useState<ReturnPhoto[]>(() => (prev?.photoIds ?? []).map((id, i) => ({
    id, fileName: `Kayıtlı fotoğraf ${i + 1}`, contentType: '', sizeBytes: 0 })));
  const [charges, setCharges] = useState<{ type: ChargeType | ''; amount: string; note: string }[]>(
    prev?.charges.map(c => ({ type: c.type, amount: String(c.amount), note: c.note ?? '' })) ?? []);
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [summary, setSummary] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const { error, attempt, setError } = useFormError();
  const formRef = useRef<HTMLFormElement>(null);

  const km = kmSummary(pickupOdometer === '' ? null : Number(pickupOdometer), returnOdometer === '' ? null : Number(returnOdometer),
    f.allowedKm);
  const kmFee = km ? extraKmAmount(km.extra, f.extraKmFee) : 0;
  const parsedCharges = useMemo(() => charges.filter(c => c.type).map(c => ({
    type: c.type as ChargeType, amount: Number(c.amount.replace(',', '.')), note: c.note.trim() || null,
  })), [charges]);

  useEffect(() => { setSummary(false); }, [returnedAt, condition, note, photos, charges, returnOdometer, pickupOdometer]);

  const addKmCharge = () => {
    if (kmFee <= 0) return;
    setCharges(cs => [...cs.filter(c => c.type !== 'KM'), { type: 'KM', amount: kmFee.toFixed(2), note: `${km?.extra} km` }]);
  };

  // car return lane 2 D: suggestions only, the company decides (same as the extra km)
  const late = lateMinutes(f.returnAt, returnedAt ? new Date(returnedAt).toISOString() : null);
  const lateDay = f.lastDayRate ?? null;
  const addLateCharge = () => {
    if (!late || !lateDay) return;
    setCharges(cs => [...cs.filter(c => c.type !== 'LATE'), { type: 'LATE', amount: lateDay.toFixed(2), note: lateText(late) }]);
  };
  const fuelShort = fuelShortText(pickupFuel, returnFuel);
  const addFuelCharge = () => {
    if (!fuelShort || charges.some(c => c.type === 'FUEL')) return;
    setCharges(cs => [...cs, { type: 'FUEL', amount: '', note: fuelShort }]);
  };

  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true);
    try {
      for (const file of Array.from(files).slice(0, MAX_RETURN_PHOTOS - photos.length)) {
        const p = await upload(file);
        setPhotos(ps => [...ps, p]);
      }
      setErrors(e => { const rest = { ...e }; delete rest.photos; return rest; });
    } catch (err) {
      setErrors(e => ({ ...e, photos: err instanceof ApiError && err.status === 415 ? 'Yalnızca JPEG veya PNG fotoğraf yükleyebilirsiniz.'
        : err instanceof ApiError && err.status === 413 ? 'Fotoğraf en fazla 10 MB olabilir.' : 'Fotoğraf yüklenemedi. Yeniden deneyin.' }));
    } finally {
      setUploading(false);
    }
  };

  const validate = () => {
    const e = returnFormErrors({ returnedAt, condition, note, photoCount: photos.length, pickupOdometer, returnOdometer, charges });
    if (withReason && !reason.trim()) e.reason = 'Lütfen bir gerekçe yazın.';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const onSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!validate()) {
      setError('Lütfen işaretli alanları düzeltin.');
      // the first marked field may be far above the button: move the focus there (a radio group gets its first radio)
      requestAnimationFrame(() => {
        const bad = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
        const target = bad && bad.matches('input, select, textarea, button') ? bad : bad?.querySelector<HTMLElement>('input, select, textarea, button');
        target?.focus();
      });
      return;
    }
    if (!summary) { setSummary(true); setError(null); return; }
    setBusy(true);
    setError(null);
    try {
      const saved = await submit({
        returnedAt: new Date(returnedAt).toISOString(),
        pickupOdometer: pickupOdometer === '' ? null : Number(pickupOdometer),
        returnOdometer: returnOdometer === '' ? null : Number(returnOdometer),
        pickupFuel, returnFuel, condition: condition as ReturnCondition, note: note.trim() || null,
        charges: parsedCharges, photoIds: photos.map(p => p.id), reason: withReason ? reason.trim() : null,
      });
      onSaved(saved);
    } catch (err) {
      setSummary(false);
      setError(err instanceof ApiError ? (returnErrorText(err.code) ?? err.message) : 'Kaydedilemedi. Yeniden deneyin.');
    } finally {
      setBusy(false);
    }
  };

  const fuelSteps = (value: number | null, set: (n: number) => void, label: string, id: string) => (
    <FuelSteps value={value} onChange={set} label={label} id={id} />
  );

  return (
    <form ref={formRef} noValidate onSubmit={onSubmit} className="space-y-space-md">
      {f.moneyNotice && (
        <p role="note" className="rounded-xl bg-secondary-container p-3 text-sm text-on-secondary-container">{f.moneyNotice}</p>
      )}

      <p role="note" className="rounded-xl bg-surface-container-low p-3 text-sm text-on-surface" data-testid="deposit-notice">
        {f.depositNotice ?? DEPOSIT_NOTICE}
      </p>

      <Section title="Dönüş">
        <div className="space-y-3">
          <Field label="Dönüş zamanı" error={errors.returnedAt}>
            <input type="datetime-local" value={returnedAt} onChange={e => setReturnedAt(e.target.value)} className={inputClass}
              {...fieldErrorProps('err-returnedAt', errors.returnedAt)} />
          </Field>
          {late && (
            <div className="space-y-2 rounded-xl bg-secondary-container p-3 text-sm text-on-secondary-container" data-testid="late-hint">
              <p>Planlanan dönüşten <span className="num font-semibold">{lateText(late)}</span>.{lateDay ? <> Bu kiralamanın bir günlük ücreti <span className="num">{money(lateDay, f.currency)}</span>.</> : null} Ek tutar sizin kararınızdır.</p>
              {lateDay ? (
                <Button type="button" variant="secondary" onClick={addLateCharge}>Geç iade için bir günlük ücreti ekle ({money(lateDay, f.currency)})</Button>
              ) : null}
            </div>
          )}
          <fieldset className="space-y-1">
            <legend className="text-xs font-medium text-on-surface-variant">Aracın durumu</legend>
            <div className="flex gap-2" role="radiogroup" aria-invalid={errors.condition ? true : undefined}>
              {(['NO_DAMAGE', 'DAMAGE'] as ReturnCondition[]).map(c => (
                <button key={c} type="button" role="radio" aria-checked={condition === c} onClick={() => setCondition(c)}
                  data-invalid={errors.condition ? 'true' : undefined}
                  className={`min-h-11 flex-1 rounded-xl px-3 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${condition === c
                    ? (c === 'DAMAGE' ? 'bg-error text-on-error' : 'bg-primary text-on-primary')
                    : 'border border-outline-variant text-on-surface hover:bg-surface-container-low active:bg-surface-container'}`}>
                  {CONDITION_LABEL[c]}
                </button>
              ))}
            </div>
            {errors.condition && <span className="block text-xs text-error">{errors.condition}</span>}
          </fieldset>
          <Field label={condition === 'DAMAGE' ? 'Hasar notu' : 'Not (isteğe bağlı)'} error={errors.note}>
            <textarea value={note} onChange={e => setNote(e.target.value)} rows={3} maxLength={2000} className={inputClass}
              {...fieldErrorProps('err-note', errors.note)} />
          </Field>
          <div className="space-y-1">
            <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-2xl border border-outline-variant px-3 text-sm font-semibold text-primary hover:bg-surface-container-low active:bg-surface-container focus-within:outline focus-within:outline-2 focus-within:outline-primary">
              <span aria-hidden="true" className="material-symbols-outlined">photo_camera</span>
              {uploading ? 'Yükleniyor...' : `Fotoğraf ekle (${photos.length}/${MAX_RETURN_PHOTOS})`}
              <input type="file" accept="image/jpeg,image/png" capture="environment" multiple className="sr-only"
                disabled={uploading || photos.length >= MAX_RETURN_PHOTOS} onChange={e => { void onFiles(e.target.files); e.target.value = ''; }}
                {...fieldErrorProps('err-photos', errors.photos)} />
            </label>
            {photos.length > 0 && (
              <ul className="flex flex-wrap gap-2 text-xs">
                {photos.map(p => (
                  <li key={p.id} className="flex items-center gap-1 rounded-xl bg-surface-container-low px-2 py-1">
                    <span className="max-w-40 truncate">{p.fileName}</span>
                    <button type="button" aria-label={`${p.fileName} fotoğrafını çıkar`} onClick={() => setPhotos(ps => ps.filter(x => x.id !== p.id))}
                      className="min-h-11 min-w-11 rounded-xl hover:bg-surface-container active:bg-surface-container-high">
                      <span aria-hidden="true" className="material-symbols-outlined text-base">close</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {errors.photos && <span id="err-photos" className="block text-xs text-error">{errors.photos}</span>}
          </div>
        </div>
      </Section>

      <Section title="Kilometre ve yakıt">
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Teslimde km" error={errors.pickupOdometer}>
              <input inputMode="numeric" value={pickupOdometer} onChange={e => setPickupOdometer(e.target.value.replace(/\D/g, ''))}
                className={`${inputClass} num`} {...fieldErrorProps('err-pickupOdometer', errors.pickupOdometer)} />
            </Field>
            <Field label="Dönüşte km" error={errors.returnOdometer}>
              <input inputMode="numeric" value={returnOdometer} onChange={e => setReturnOdometer(e.target.value.replace(/\D/g, ''))}
                className={`${inputClass} num`} {...fieldErrorProps('err-returnOdometer', errors.returnOdometer)} />
            </Field>
          </div>
          <p className="text-sm text-on-surface-variant">
            {f.allowedKm != null ? <>İzin verilen: <span className="num">{f.allowedKm}</span> km.</> : 'Kilometre sınırı yok.'}
            {km && <> Yapılan: <span className="num">{km.driven}</span> km.</>}
            {km && km.extra > 0 && <> Fazla: <span className="num">{km.extra}</span> km.</>}
          </p>
          {kmFee > 0 && (
            <Button type="button" variant="secondary" onClick={addKmCharge}>
              Ek kilometre ücretini ekle ({money(kmFee, f.currency)})
            </Button>
          )}
          {fuelSteps(pickupFuel, setPickupFuel, 'Teslimde yakıt', 'fuel-pickup')}
          {fuelSteps(returnFuel, setReturnFuel, 'Dönüşte yakıt', 'fuel-return')}
          {fuelShort && (
            <div className="space-y-2 rounded-xl bg-secondary-container p-3 text-sm text-on-secondary-container" data-testid="fuel-hint">
              <p>{fuelShort} Yakıt farkını isterseniz tutarı siz yazın.</p>
              {!charges.some(c => c.type === 'FUEL') && (
                <Button type="button" variant="secondary" onClick={addFuelCharge}>Yakıt farkı satırı ekle</Button>
              )}
            </div>
          )}
        </div>
      </Section>

      <Section title="Ek tutarlar" description={CHARGES_NOTICE}>
        <div className="space-y-3">
          {charges.map((c, i) => (
            <div key={i} className="grid grid-cols-1 gap-2 rounded-xl border border-outline-variant p-2 sm:grid-cols-3">
              <Field label="Tür" error={errors[`charges.${i}.type`]}>
                <select value={c.type} onChange={e => setCharges(cs => cs.map((x, j) => j === i ? { ...x, type: e.target.value as ChargeType } : x))}
                  className={inputClass} {...fieldErrorProps(`err-ct-${i}`, errors[`charges.${i}.type`])}>
                  <option value="">Seçin</option>
                  {CHARGE_TYPES.map(t => <option key={t} value={t}>{CHARGE_LABEL[t]}</option>)}
                </select>
              </Field>
              <Field label={`Tutar (${f.currency})`} error={errors[`charges.${i}.amount`]}>
                <input inputMode="decimal" value={c.amount} onChange={e => setCharges(cs => cs.map((x, j) => j === i ? { ...x, amount: e.target.value } : x))}
                  className={`${inputClass} num`} {...fieldErrorProps(`err-ca-${i}`, errors[`charges.${i}.amount`])} />
              </Field>
              <Field label="Açıklama" error={errors[`charges.${i}.note`]}>
                <input value={c.note} maxLength={300} onChange={e => setCharges(cs => cs.map((x, j) => j === i ? { ...x, note: e.target.value } : x))}
                  className={inputClass} {...fieldErrorProps(`err-cn-${i}`, errors[`charges.${i}.note`])} />
              </Field>
              <Button type="button" variant="ghost" icon="delete" onClick={() => setCharges(cs => cs.filter((_, j) => j !== i))}>Çıkar</Button>
            </div>
          ))}
          <Button type="button" variant="secondary" icon="add" onClick={() => setCharges(cs => [...cs, { type: '', amount: '', note: '' }])}>
            Ek tutar ekle
          </Button>
        </div>
      </Section>

      {withReason && (
        <Section title="Gerekçe">
          <Field label="Firma adına neden kaydediyorsunuz?" error={errors.reason}>
            <textarea value={reason} onChange={e => setReason(e.target.value)} rows={2} maxLength={500} className={inputClass}
              {...fieldErrorProps('err-reason', errors.reason)} />
          </Field>
        </Section>
      )}

      {summary && (
        <Section title="Özet">
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
            <dt className="text-on-surface-variant">Dönüş</dt><dd className="num">{new Date(returnedAt).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', dateStyle: 'short', timeStyle: 'short' })}</dd>
            <dt className="text-on-surface-variant">Durum</dt><dd>{condition ? CONDITION_LABEL[condition] : ''}</dd>
            <dt className="text-on-surface-variant">Fotoğraf</dt><dd className="num">{photos.length}</dd>
            {km && <><dt className="text-on-surface-variant">Yapılan km</dt><dd className="num">{km.driven}</dd></>}
            {returnFuel != null && <><dt className="text-on-surface-variant">Dönüşte yakıt</dt><dd>{fuelLabel(returnFuel)}</dd></>}
            <dt className="text-on-surface-variant">Ek tutarlar</dt><dd className="num">{money(chargesTotal(parsedCharges), f.currency)}</dd>
          </dl>
          {depositAfterReturnText(f.depositAmount, chargesTotal(parsedCharges), n => money(n, f.currency)) && (
            <p className="mt-2 text-sm font-medium text-on-surface" data-testid="deposit-after">{depositAfterReturnText(f.depositAmount, chargesTotal(parsedCharges), n => money(n, f.currency))}</p>
          )}
          <p className="mt-2 text-xs text-on-surface-variant">{CHARGES_NOTICE}</p>
        </Section>
      )}

      <FormError message={error} attempt={attempt} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy || uploading}>
          {busy ? 'Kaydediliyor...' : summary ? 'Dönüşü kaydet' : 'Özeti gör'}
        </Button>
        {summary && <Button type="button" variant="secondary" onClick={() => setSummary(false)}>Düzenle</Button>}
      </div>
    </form>
  );
}
