'use client';

import { FormEvent, useEffect, useState } from 'react';
import { ApiError } from '@/lib/api';
import { adminApi } from '@/lib/admin';
import { PAYOUT_DAYS_MAX, PAYOUT_DAYS_MIN, parsePayoutDaysInput } from '@/lib/business-money';
import { useSingleFlight } from '@/lib/use-single-flight';
import { Button, Field, inputClass, Section } from '@/components/panel';

/** DECISIONS-3112-CONTRACT.md 10.2: the "N iş günü" shown on /isletme. Empty means no promise on the page. */
export function PayoutDaySetting() {
  const flight = useSingleFlight();
  const [value, setValue] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void adminApi.payoutSettings().then(res => {
      if (cancelled) return;
      const d = res.data?.payoutBusinessDays;
      setValue(d == null ? '' : String(d));
      setLoaded(true);
    }).catch(() => { if (!cancelled) setError('Ödeme günü yüklenemedi'); });
    return () => { cancelled = true; };
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = parsePayoutDaysInput(value);
    if (parsed === undefined) { setError(`İş günü ${PAYOUT_DAYS_MIN} ile ${PAYOUT_DAYS_MAX} arasında bir tam sayı olmalı. Boş bırakırsanız sayfada söz verilmez.`); setSaved(null); return; }
    await flight('payout-day', async () => {
      try {
        const res = await adminApi.setPayoutSettings(parsed);
        const d = res.data?.payoutBusinessDays;
        setValue(d == null ? '' : String(d));
        setError(null);
        setSaved(d == null ? 'Kaydedildi. İşletme sayfasında ödeme süresi gösterilmeyecek.' : `Kaydedildi. İşletme sayfasında ${d} iş günü yazar.`);
      } catch (cause) {
        setSaved(null);
        setError(cause instanceof ApiError ? cause.message || 'Kaydedilemedi' : 'Kaydedilemedi');
      }
    });
  }

  return (
    <Section id="payout-day" title="Ödeme süresi" description="İşletme sayfasında yazan &quot;N iş günü&quot;. Sayı vermezseniz sayfada süre sözü verilmez.">
      <form onSubmit={submit} className="flex flex-wrap items-end gap-3" data-testid="payout-day-form">
        <Field label="İş günü" hint={`${PAYOUT_DAYS_MIN} ile ${PAYOUT_DAYS_MAX} arası, boş olabilir`}>
          <input className={`${inputClass} w-32`} inputMode="numeric" value={value} disabled={!loaded && !error}
            onChange={ev => { setValue(ev.target.value); setSaved(null); }} data-testid="payout-day-input" />
        </Field>
        <Button type="submit" disabled={!loaded}>Kaydet</Button>
      </form>
      {error && <p className="mt-3 rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container" role="alert">{error}</p>}
      {saved && <p className="mt-3 text-sm text-on-surface-variant" role="status">{saved}</p>}
    </Section>
  );
}
