'use client';

import { LEDGER_DESCRIPTION_LABEL } from '@/lib/order-money';
import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { Button, DataTable, EmptyState, Field, PageHeader, Section, focusRing, inputClass } from '@/components/panel';
import { cn } from '@/lib/utils';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { flightErrorMessage, getSupplierAccounts, getSupplierLedger, LEDGER_TYPE_LABEL, newIdempotencyKey, topUpSupplier } from '@/lib/flight';
import { LateDuffelTickets } from '@/components/admin/LateDuffelTickets';
import type { SupplierAccount, SupplierLedgerRow } from '@/lib/flight';

const money = (v: number, currency: string) => new Intl.NumberFormat('tr-TR', { style: 'currency', currency }).format(v);

export default function SupplierBalancePage() {
  const { user } = useAuth();
  const [accounts, setAccounts] = useState<SupplierAccount[] | null>(null);
  const [selected, setSelected] = useState('');
  const [ledger, setLedger] = useState<SupplierLedgerRow[]>([]);
  const [supplier, setSupplier] = useState('');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState('EUR');
  const [reference, setReference] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const keyRef = useRef(newIdempotencyKey());

  const loadAccounts = useCallback(async () => {
    try {
      const res = await getSupplierAccounts();
      setAccounts(res.data);
      setSelected(prev => prev || res.data[0]?.supplier || '');
    } catch (cause) {
      setError(flightErrorMessage((cause as ApiError).code, 'Bakiyeler yüklenemedi.'));
    }
  }, []);

  useEffect(() => { if (user?.role === 'ADMIN') void Promise.resolve().then(loadAccounts); }, [user, loadAccounts]);

  useEffect(() => {
    if (!selected) return;
    let alive = true;
    getSupplierLedger(selected).then(res => { if (alive) setLedger(res.data.items); }).catch(() => { if (alive) setLedger([]); });
    return () => { alive = false; };
  }, [selected, accounts]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = Number(amount);
    if (!supplier.trim() || !(value > 0) || !reference.trim()) { setError('Tedarikçi, tutar ve referans zorunlu.'); return; }
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const res = await topUpSupplier(supplier.trim().toUpperCase(), { amount: value, currency, reference: reference.trim(), idempotencyKey: keyRef.current });
      keyRef.current = newIdempotencyKey();
      setMessage(`Bakiye yüklendi, yeni bakiye ${money(res.data.balance, res.data.currency)}.`);
      setAmount('');
      setReference('');
      setSelected(res.data.supplier);
      await loadAccounts();
    } catch (cause) {
      setError(flightErrorMessage((cause as ApiError).code, 'Bakiye yüklenemedi.'));
    } finally {
      setBusy(false);
    }
  }

  if (user?.role !== 'ADMIN') {
    return <div className="py-12 text-center"><span aria-hidden="true" className="material-symbols-outlined text-outline text-5xl mb-3 block">lock</span><p className="text-sm text-on-surface-variant">Bu sayfa yalnızca yöneticiler içindir</p></div>;
  }

  return (
    <div className="space-y-space-md">
      <PageHeader title="Tedarikçi Bakiyesi" subtitle="Bakiye yalnızca burada elle yüklenir. Bilet kesiminde tedarikçi bakiyesi yetersizse bilet kesilmez ve sipariş iade edilir." />
      {error && <p role="alert" className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{error}</p>}
      {message && <p role="status" className="rounded-lg bg-success-container px-3 py-2 text-sm text-on-success-container">{message}</p>}

      {accounts && accounts.length === 0 ? (
        <EmptyState icon="account_balance_wallet" title="Tedarikçi bakiyesi yok. Aşağıdan ilk yüklemeyi yapın." />
      ) : (
        <div role="group" aria-label="Tedarikçiler" className="grid gap-3 md:grid-cols-3">
          {(accounts ?? []).map(a => (
            <button key={a.supplier} type="button" aria-pressed={selected === a.supplier} onClick={() => setSelected(a.supplier)}
              className={cn('rounded-xl border p-4 text-left transition-colors active:scale-[0.99] motion-reduce:active:scale-100', focusRing,
                selected === a.supplier
                  ? 'border-primary bg-primary-container/60 hover:bg-primary-container'
                  : 'border-outline-variant bg-surface-container-lowest hover:border-primary/60 hover:bg-surface-container-low active:bg-surface-container')}>
              <p className="text-sm font-medium text-on-surface-variant">{a.supplier}</p>
              <p className="mt-1 font-display text-2xl font-bold tabular-nums text-on-surface">{money(a.balance, a.currency)}</p>
            </button>
          ))}
        </div>
      )}

      <Section id="supplier-topup" title="Bakiye Yükle">
        <form onSubmit={submit} className="grid gap-4 md:grid-cols-4">
          <Field label="Tedarikçi kodu">
            <input value={supplier} onChange={e => setSupplier(e.target.value)} placeholder="Tedarikçi kodu" maxLength={30} className={`${inputClass} uppercase`} />
          </Field>
          <Field label="Tutar">
            <input value={amount} onChange={e => setAmount(e.target.value)} type="number" min="0.01" step="0.01" placeholder="Tutar" className={inputClass} />
          </Field>
          <Field label="Para birimi">
            <input value={currency} onChange={e => setCurrency(e.target.value.toUpperCase())} maxLength={3} placeholder="EUR" className={`${inputClass} uppercase`} />
          </Field>
          <Field label="Referans">
            <input value={reference} onChange={e => setReference(e.target.value)} maxLength={200} placeholder="Referans (havale no)" className={inputClass} />
          </Field>
          <div className="flex justify-end border-t border-outline-variant pt-4 md:col-span-4">
            <Button type="submit" disabled={busy}>{busy ? 'Yükleniyor...' : 'Bakiye Yükle'}</Button>
          </div>
        </form>
      </Section>

      {selected && (
        <Section id="supplier-ledger" title={`${selected} hareketleri`}>
          <DataTable<SupplierLedgerRow>
            caption={`${selected} hareketleri`}
            rows={ledger}
            rowKey={r => String(r.id)}
            empty={<EmptyState bare icon="receipt_long" title="Hareket yok" />}
            columns={[
              { key: 'date', header: 'Tarih', cell: r => new Date(r.createdAt).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' }) },
              { key: 'type', header: 'Tür', primary: true, cell: r => LEDGER_TYPE_LABEL[r.entryType] ?? r.entryType },
              { key: 'ref', header: 'Referans', cell: r => (r.reference ? LEDGER_DESCRIPTION_LABEL[r.reference] ?? r.reference : '-') },
              { key: 'amount', header: 'Tutar', numeric: true, cell: r => money(r.amount, r.currency) },
              { key: 'balance', header: 'Bakiye', numeric: true, cell: r => money(r.balanceAfter, r.currency) },
            ]}
          />
        </Section>
      )}

      <LateDuffelTickets />
    </div>
  );
}
