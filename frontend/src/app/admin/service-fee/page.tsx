'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { ApiError } from '@/lib/api';
import { serviceFeeApi } from '@/lib/pricing';
import { parseFee, serviceFeeLabel, type ServiceFee, type ServiceFeeChange } from '@/lib/service-fee';
import { useSingleFlight } from '@/lib/use-single-flight';
import { Button, Card, Field, inputClass, LoadingRows, PageHeader } from '@/components/partner/ui';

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
    <div className="space-y-6">
      <PageHeader title="Uçuş hizmet bedeli"
        subtitle="Waylo uçuşları havayolunun acentesi olarak satar ve komisyon yerine yolcu ve uçuş başına hizmet bedeli alır." />
      {error && <p className="text-sm text-error" role="alert">{error}</p>}
      {saved && <p className="text-sm text-success" role="status">{saved}</p>}
      <Card className="p-5">
        {fee === null ? <LoadingRows /> : (
          <form onSubmit={submit} className="space-y-4 max-w-md">
            <Field label="Yolcu başına, uçuş başına tutar (TL)" hint="Müşteri iptalinde iade edilmez, havayolu veya Waylo iptalinde iade edilir.">
              <input className={inputClass} value={amount} onChange={e => setAmount(e.target.value)} inputMode="decimal"
                aria-label="Hizmet bedeli tutarı" data-testid="service-fee-amount" />
            </Field>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={enabled} onChange={e => setEnabled(e.target.checked)} data-testid="service-fee-enabled" />
              Hizmet bedeli alınsın
            </label>
            <p className="text-sm text-on-surface-variant" data-testid="service-fee-preview">
              Müşteri görür: {enabled ? serviceFeeLabel(parseFee(amount) ?? 0) ?? 'Hizmet bedeli yok' : 'Hizmet bedeli yok'}
            </p>
            <Button type="submit" icon="save">Kaydet</Button>
          </form>
        )}
      </Card>
      <Card className="p-5">
        <h2 className="text-sm font-semibold mb-3">Değişiklik geçmişi</h2>
        {history.length === 0 ? <p className="text-sm text-on-surface-variant">Henüz değişiklik yok.</p> : (
          <table className="w-full text-sm">
            <thead><tr className="text-left text-on-surface-variant"><th>Tarih</th><th>Eski</th><th>Yeni</th><th>Durum</th><th>Değiştiren</th></tr></thead>
            <tbody>
              {history.map(h => (
                <tr key={h.changedAt + h.newAmount} className="border-t border-outline-variant/40">
                  <td>{when(h.changedAt)}</td>
                  <td>{money(h.oldAmount)} TL</td>
                  <td>{money(h.newAmount)} TL</td>
                  <td>{h.newEnabled ? 'Açık' : 'Kapalı'}</td>
                  <td>{h.changedBy ?? '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
