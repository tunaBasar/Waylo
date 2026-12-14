'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { ApiError } from '@/lib/api';
import { serviceFeeApi } from '@/lib/pricing';
import { parseFee, serviceFeeLabel, type ServiceFee, type ServiceFeeChange } from '@/lib/service-fee';
import { useSingleFlight } from '@/lib/use-single-flight';
import { Button, DataTable, EmptyState, Field, inputClass, LoadingRows, PageHeader, Section } from '@/components/panel';

const errorText = (cause: unknown, fallback: string) => (cause instanceof ApiError ? cause.message || fallback : fallback);
const money = (v: number | null) => (v === null ? '-' : Number(v).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const when = (iso: string) => new Date(iso).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' });

/** FLIGHT-AGENT-CONTRACT.md 1.1: flight service fee per passenger per leg, audited, affects new orders only. */
export default function ServiceFeePage() {
  const flight = useSingleFlight();
  const [fee, setFee] = useState<ServiceFee | null>(null);
  const [history, setHistory] = useState<ServiceFeeChange[]>([]);
  const [amount, setAmount] = useState('');
  const [enabled, setEnabled] = useState(true);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');

  const load = useCallback(async () => {
    try {
      const [f, h] = await Promise.all([serviceFeeApi.adminGet(), serviceFeeApi.history()]);
      setFee(f);
      setHistory(h ?? []);
      setAmount(money(Number(f.amount)));
      setEnabled(f.enabled);
    } catch (cause) { setError(errorText(cause, 'Hizmet bedeli yüklenemedi')); }
  }, []);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const v = parseFee(amount);
    if (v === null) { setError('Tutar 0 ile 10.000 TL arasında olmalı, en fazla iki ondalık, örneğin 49 ya da 49,90.'); return; }
    await flight('service-fee', async () => {
      setError(''); setSaved('');
      try {
        await serviceFeeApi.update(v, enabled);
        setSaved('Kaydedildi. Yeni tutar yalnızca bundan sonra oluşturulan siparişlere uygulanır.');
        await load();
      } catch (cause) { setError(errorText(cause, 'Hizmet bedeli kaydedilemedi')); }
    });
  }

  return (
    <div className="space-y-space-md">
      <PageHeader title="Uçuş hizmet bedeli"
        subtitle="Waylo uçuşları havayolunun acentesi olarak satar ve komisyon yerine yolcu ve uçuş başına hizmet bedeli alır." />
      {error && <p className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container" role="alert">{error}</p>}
      {saved && <p className="rounded-lg bg-success-container px-3 py-2 text-sm text-on-success-container" role="status">{saved}</p>}
      <Section id="service-fee" title="Hizmet bedeli">
        {fee === null ? <LoadingRows /> : (
          <form onSubmit={submit} className="space-y-4">
            <div className="max-w-md space-y-4">
              <Field label="Yolcu başına, uçuş başına tutar (TL)" hint="Müşteri iptalinde iade edilmez, havayolu veya Waylo iptalinde iade edilir.">
                <input className={inputClass} value={amount} onChange={e => setAmount(e.target.value)} inputMode="decimal"
                  aria-label="Hizmet bedeli tutarı" data-testid="service-fee-amount" />
              </Field>
              <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-on-surface">
                <input type="checkbox" className="h-5 w-5 accent-primary" checked={enabled} onChange={e => setEnabled(e.target.checked)} data-testid="service-fee-enabled" />
                Hizmet bedeli alınsın
              </label>
              <p className="text-sm text-on-surface-variant" data-testid="service-fee-preview">
                Müşteri görür: {enabled ? serviceFeeLabel(parseFee(amount) ?? 0) ?? 'Hizmet bedeli yok' : 'Hizmet bedeli yok'}
              </p>
            </div>
            <div className="flex justify-end border-t border-outline-variant pt-4">
              <Button type="submit" icon="save">Kaydet</Button>
            </div>
          </form>
        )}
      </Section>
      <Section id="service-fee-history" title="Değişiklik geçmişi">
        <DataTable<ServiceFeeChange>
          caption="Değişiklik geçmişi"
          rows={history}
          rowKey={h => h.changedAt + h.newAmount}
          empty={<EmptyState bare icon="history" title="Henüz değişiklik yok." />}
          columns={[
            { key: 'date', header: 'Tarih', primary: true, cell: h => when(h.changedAt) },
            { key: 'old', header: 'Eski', numeric: true, cell: h => `${money(h.oldAmount)} TL` },
            { key: 'new', header: 'Yeni', numeric: true, cell: h => `${money(h.newAmount)} TL` },
            { key: 'state', header: 'Durum', cell: h => (h.newEnabled ? 'Açık' : 'Kapalı') },
            { key: 'by', header: 'Değiştiren', cell: h => h.changedBy ?? '-' },
          ]}
        />
      </Section>
    </div>
  );
}
