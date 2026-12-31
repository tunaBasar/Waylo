'use client';

import { FormEvent, useRef, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { adjustmentError, balanceText } from '@/lib/loyalty';
import { useT } from '@/lib/i18n-context';

/** LOYALTY-CONTRACT.md 5 admin: manual +/- points with a required reason (ledger type ADJUST). One request key per submit. */
export function LoyaltyAdjust({ customerId, points, onDone }: { customerId: string; points: number; onDone: (newPoints: number) => void }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const key = useRef<string>('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    const err = adjustmentError(amount, reason);
    if (err) { setMsg(err); return; }
    if (busy) return;
    setBusy(true); setMsg('');
    if (!key.current) key.current = crypto.randomUUID(); // double click / retry books once
    try {
      const delta = Number(amount);
      await api.post(`/api/customers/${encodeURIComponent(customerId)}/loyalty/adjustments`,
        { points: delta, reason: reason.trim(), requestKey: key.current });
      key.current = '';
      setAmount(''); setReason(''); setOpen(false);
      onDone(points + delta);
    } catch (cause) {
      setMsg(cause instanceof ApiError ? cause.message : t('Puan düzeltilemedi'));
    } finally { setBusy(false); }
  }

  return (
    <div className="mt-2 text-xs" data-testid="loyalty-adjust">
      <div className="flex items-center gap-2">
        <span className="text-on-surface-variant">{balanceText(points)}</span>
        <button type="button" className="font-medium text-primary" onClick={() => setOpen(o => !o)}>{t('Puan düzelt')}</button>
      </div>
      {open && (
        <form onSubmit={submit} className="mt-2 flex flex-wrap items-end gap-2">
          <input aria-label={t('Puan (+/-)')} value={amount} onChange={e => setAmount(e.target.value)} placeholder="+500 / -500"
            className="w-24 rounded-lg bg-surface-container px-2 py-1" inputMode="numeric" />
          <input aria-label={t('Gerekçe')} value={reason} onChange={e => setReason(e.target.value)} placeholder={t('Gerekçe (zorunlu)')} maxLength={500}
            className="min-w-[12rem] flex-1 rounded-lg bg-surface-container px-2 py-1" />
          <button type="submit" disabled={busy} className="rounded-lg bg-primary px-3 py-1 text-on-primary disabled:opacity-50">
            {busy ? 'Kaydediliyor...' : t('Kaydet')}
          </button>
        </form>
      )}
      {msg && <p className="mt-1 text-error" role="alert">{msg}</p>}
    </div>
  );
}
