'use client';

/**
 * SHORT-CODE-CONTRACT 3 (z2): "Teslim et" on the rental card. Asks the customer's code (QR text or the 8-sign short
 * code) and optional km and fuel, then the same redeem as the scan page, so the desk hands over without the scan page.
 */
import { useState } from 'react';
import { ApiError } from '@/lib/api';
import { isRedeemCode, redeemCode } from '@/lib/voucher-redeem';
import { redeemErrorMessage } from '@/lib/voucher';
import { Button, inputClass } from '@/components/partner/ui';
import { firstProblem } from '@/lib/form-gate';

export function HandOverButton({ organizationId, onDone }: { organizationId: string; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [km, setKm] = useState('');
  const [fuel, setFuel] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!open) return <Button variant="secondary" onClick={() => setOpen(true)}>Teslim et</Button>;
  async function submit() {
    if (!isRedeemCode(code)) { setError(redeemErrorMessage('INVALID_VOUCHER', undefined, null, 'CAR')); return; }
    setBusy(true); setError(null);
    try {
      await redeemCode(organizationId, code, {
        pickupOdometer: km.trim() ? Number(km) : null,
        pickupFuel: fuel.trim() ? Number(fuel) : null,
      });
      setOpen(false);
      onDone();
    } catch (e) {
      setError(e instanceof ApiError ? redeemErrorMessage(e.code, e.message, e.body, 'CAR') : redeemErrorMessage(null));
    } finally { setBusy(false); }
  }
  return (
    <form className="w-64 space-y-2" data-testid="hand-over" onSubmit={e => { e.preventDefault(); void submit(); }}>
      <label className="block text-sm">Müşterinin kodu (QR veya kısa kod)
        <input value={code} onChange={e => setCode(e.target.value)} placeholder="ABCD-EFGH" autoCapitalize="characters"
          autoComplete="off" spellCheck={false} className={`${inputClass} num mt-1`} autoFocus />
      </label>
      <div className="flex gap-2">
        <label className="block flex-1 text-sm">Km (isteğe bağlı)
          <input inputMode="numeric" value={km} onChange={e => setKm(e.target.value.replace(/\D/g, ''))} className={`${inputClass} num mt-1`} />
        </label>
        <label className="block w-24 text-sm">Yakıt (0-8)
          <input inputMode="numeric" value={fuel} onChange={e => setFuel(e.target.value.replace(/[^0-8]/g, '').slice(0, 1))} className={`${inputClass} num mt-1`} />
        </label>
      </div>
      {error && <p role="alert" className="text-sm text-error">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" disabled={busy} blocked={firstProblem([[code.trim(), 'Teslim kodunu yazın.']])}>{busy ? 'Kontrol ediliyor...' : 'Teslim et'}</Button>
        <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Vazgeç</Button>
      </div>
    </form>
  );
}
