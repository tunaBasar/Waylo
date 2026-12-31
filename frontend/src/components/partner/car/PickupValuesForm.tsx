'use client';

import { useState } from 'react';
import { ApiError } from '@/lib/api';
import { Button, Field, inputClass } from '@/components/partner/ui';
import { FormError, fieldErrorProps, useFormError } from '@/lib/form-errors';
import { carReturnApi } from '@/lib/car-return-api';
import { returnErrorText } from '@/lib/car-return';
import { FuelSteps } from '@/components/partner/car/FuelSteps';

/**
 * DECISIONS-3112 1.3: "Teslim bilgileri" right after the QR scan of a car, optional. Km and fuel are kept the first time only;
 * the company compares them at the return. The rental id comes with the scan answer.
 */
export function PickupValuesForm({ organizationId, rentalId }: { organizationId: string; rentalId: string }) {
  const [km, setKm] = useState('');
  const [fuel, setFuel] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<'saved' | 'skipped' | null>(null);
  const [kmError, setKmError] = useState<string | null>(null);
  const { error, attempt, setError } = useFormError();

  if (done === 'saved') return <p role="status" className="text-sm">Teslim bilgileri kaydedildi.</p>;
  if (done === 'skipped') return null;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const n = km.trim() === '' ? null : Number(km);
    if (n !== null && (!Number.isInteger(n) || n < 0)) { setKmError('Kilometre 0 veya daha büyük olmalı.'); setError('Lütfen işaretli alanı düzeltin.'); return; }
    if (n === null && fuel === null) { setError('Kilometre veya yakıt girin ya da atlayın.'); return; }
    setKmError(null);
    setBusy(true);
    setError(null);
    try {
      await carReturnApi.pickupValues(organizationId, rentalId, { odometer: n, fuel });
      setDone('saved');
    } catch (err) {
      setError(err instanceof ApiError ? (returnErrorText(err.code) ?? err.message) : 'Kaydedilemedi. Yeniden deneyin.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} noValidate className="space-y-3 rounded-xl border border-outline-variant bg-surface-container-lowest p-3 text-on-surface">
      <p className="font-semibold">Teslim bilgileri</p>
      <p className="text-xs text-on-surface-variant">İsteğe bağlı. Dönüşte karşılaştırırsınız; ek kilometre bu değerle hesaplanır.</p>
      <Field label="Kilometre" error={kmError}>
        <input inputMode="numeric" value={km} onChange={e => setKm(e.target.value.replace(/\D/g, ''))} className={`${inputClass} num`}
          {...fieldErrorProps('pickup-km-error', kmError)} />
      </Field>
      <FuelSteps value={fuel} onChange={setFuel} label="Yakıt" id="pickup-fuel" />
      <FormError message={error} attempt={attempt} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy}>{busy ? 'Kaydediliyor...' : 'Kaydet'}</Button>
        <Button type="button" variant="secondary" onClick={() => setDone('skipped')}>Atla</Button>
      </div>
    </form>
  );
}
