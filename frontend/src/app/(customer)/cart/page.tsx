'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api, ApiError, ADMIN_CANNOT_PURCHASE_MESSAGE } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { isLicenceCode, licenceErrorMessage, LICENCE_PATH } from '@/lib/licence';
import {
  hasMixedCurrency, itemIndexMessage, loadCart, removeItem, saveCart, toPackageRequest, totalsByCurrency, withIdentities, type CartItem,
} from '@/lib/cart';
import {
  NATIONALITIES, duplicateIdentityIndex, identityError, type IdentityInput, type IdentityType,
} from '@/lib/identity';
import { normalizePromoCode, promoErrorMessage } from '@/lib/pricing';

const VERTICAL_LABEL: Record<string, string> = { HOTEL: 'Otel', CAR: 'Arac', FLIGHT: 'Ucus', BUS: 'Otobus' };

const IDENTITY_NOTE = 'Guvenliginiz icin kimlik numaralari cihazda saklanmaz. Lutfen yeniden girin.';

function identityInputs(item: CartItem): (IdentityInput & { nationality: string })[] {
  const list = item.vertical === 'FLIGHT' ? [item.request as Record<string, unknown>]
    : Array.isArray(item.request.passengers) ? (item.request.passengers as Record<string, unknown>[]) : [];
  return list.map(p => ({
    identityType: (p.identityType === 'PASSPORT' ? 'PASSPORT' : 'TCKN') as IdentityType,
    identityNumber: typeof p.identityNumber === 'string' ? p.identityNumber : '',
    nationality: typeof p.nationality === 'string' ? p.nationality : '',
  }));
}

function itemIdentitiesOk(item: CartItem): boolean {
  if (item.vertical !== 'BUS' && item.vertical !== 'FLIGHT') return true;
  const inputs = identityInputs(item);
  return inputs.length > 0 && inputs.every(i => identityError(i) === null) && duplicateIdentityIndex(inputs) < 0;
}

/** Per-passenger identity inputs of a restored bus item. Values stay in memory (see lib/cart.ts). */
function CartIdentity({ item, onChange }: { item: CartItem; onChange: (inputs: IdentityInput[]) => void }) {
  const inputs = identityInputs(item);
  const flight = item.vertical === 'FLIGHT';
  const raw = flight ? [item.request as Record<string, unknown>]
    : Array.isArray(item.request.passengers) ? (item.request.passengers as Record<string, unknown>[]) : [];
  const dup = duplicateIdentityIndex(inputs);
  const patch = (idx: number, p: Partial<IdentityInput>) => onChange(inputs.map((x, j) => (j === idx ? { ...x, ...p } : x)));
  return (
    <div className="mt-3 w-full space-y-2">
      <p className="text-xs text-on-surface-variant">{IDENTITY_NOTE}</p>
      {inputs.map((p, idx) => {
        const err = p.identityNumber.trim() ? identityError(p) : null;
        const label = flight ? `${String(raw[idx]?.passengerFirstName ?? '')} ${String(raw[idx]?.passengerLastName ?? '')}`.trim() || 'Yolcu'
          : `${typeof raw[idx]?.name === 'string' ? raw[idx].name as string : 'Yolcu'} (koltuk ${String(raw[idx]?.seatNo ?? idx + 1)})`;
        return (
          <div key={idx} className="flex flex-wrap items-center gap-2">
            <span className="w-full text-xs text-on-surface">{label}</span>
            {p.identityType === 'TCKN' ? (
              <input value={p.identityNumber} inputMode="numeric" autoComplete="off" maxLength={11} placeholder="T.C. Kimlik No"
                aria-label={`${label} T.C. Kimlik No`}
                onChange={e => patch(idx, { identityNumber: e.target.value.replace(/\D/g, '') })}
                className="min-w-[160px] rounded-lg bg-surface-container px-3 py-2 text-sm" />
            ) : (
              <>
                <input value={p.identityNumber} autoComplete="off" maxLength={20} placeholder="Pasaport No"
                  aria-label={`${label} Pasaport No`}
                  onChange={e => patch(idx, { identityNumber: e.target.value })}
                  className="min-w-[140px] rounded-lg bg-surface-container px-3 py-2 text-sm" />
                <select value={p.nationality ?? ''} aria-label={`${label} Uyruk`}
                  onChange={e => patch(idx, { nationality: e.target.value })}
                  className="min-w-[160px] rounded-lg bg-surface-container px-3 py-2 text-sm">
                  <option value="">Uyruk secin</option>
                  {NATIONALITIES.map(n => <option key={n.code} value={n.code}>{n.name}</option>)}
                </select>
              </>
            )}
            <label className="flex items-center gap-1 text-xs text-on-surface-variant">
              <input type="checkbox" checked={p.identityType === 'PASSPORT'}
                onChange={e => patch(idx, { identityType: e.target.checked ? 'PASSPORT' : 'TCKN', identityNumber: '', nationality: '' })} />
              T.C. vatandasi degilim
            </label>
            {err && <p className="w-full text-xs text-error">{err}</p>}
            {dup === idx && <p className="w-full text-xs text-error">Ayni kimlik bilgisi baska bir yolcuda var.</p>}
          </div>
        );
      })}
    </div>
  );
}

function money(amount: number, currency: string) {
  return `${amount.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ${currency}`;
}

export default function CartPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const [items, setItems] = useState<CartItem[]>([]);
  const [ready, setReady] = useState(false);
  const [promo, setPromo] = useState('');
  const [busy, setBusy] = useState(false);
  const buyInFlight = useRef(false);
  const [error, setError] = useState('');
  const [licenceErr, setLicenceErr] = useState(false);

  const refresh = useCallback(() => setItems(loadCart()), []);
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    refresh();
    setReady(true);
    window.addEventListener('waylo-cart', refresh);
    return () => window.removeEventListener('waylo-cart', refresh);
  }, [refresh]);
  /* eslint-enable react-hooks/set-state-in-effect */

  async function buy() {
    if (authLoading) return; // F78: session not read yet, never bounce a member through /login
    if (!user) { router.push('/login'); return; }
    if (buyInFlight.current) return;
    buyInFlight.current = true;
    setBusy(true);
    setError('');
    setLicenceErr(false);
    try {
      const res = await api.post<{ id: string }>('/api/orders/package',
        toPackageRequest(items, promo.trim() ? normalizePromoCode(promo) : undefined, { firstName: user.firstName, lastName: user.lastName }));
      saveCart([]);
      router.push(`/orders?created=${encodeURIComponent(res.data.id)}`);
    } catch (err) {
      if (err instanceof ApiError) {
        let which: string | null = null;
        const m = /^Item (\d+):/.exec(err.message);
        if (m) which = itemIndexMessage(Number(m[1]), items);
        setLicenceErr(isLicenceCode(err.code));
        const base = licenceErrorMessage(err.code, err.message) ?? (err.code === 'ADMIN_CANNOT_PURCHASE' ? ADMIN_CANNOT_PURCHASE_MESSAGE
          : promoErrorMessage(err.code) ?? (err.status === 409 ? 'Musaitlik kalmadi'
            : err.status === 422 ? 'Teklifin suresi dolmus olabilir' : err.status === 503 ? 'Bir servis su an yanit vermiyor, tekrar deneyin' : 'Sepet satin alinamadi'));
        setError(which ? `${which}: ${base}. Hicbir ayirma yapilmadi.` : base);
      } else {
        setError('Sepet satin alinamadi');
      }
    } finally {
      setBusy(false);
      buyInFlight.current = false;
    }
  }

  if (!ready) return <p className="text-sm text-on-surface-variant">Yukleniyor...</p>;
  const totals = Object.entries(totalsByCurrency(items));
  const mixed = hasMixedCurrency(items);
  const identitiesOk = items.every(itemIdentitiesOk);

  return (
    <div className="space-y-space-md">
      <h2 className="text-xl font-semibold text-on-surface tracking-tight">Sepet</h2>
      {items.length === 0 ? (
        <p className="py-12 text-center text-sm text-on-surface-variant">
          Sepetiniz bos. <Link href="/hotels" className="text-primary underline">Otel</Link>, <Link href="/vehicles" className="text-primary underline">arac</Link>,{' '}
          <Link href="/flights" className="text-primary underline">ucus</Link> veya <Link href="/bus" className="text-primary underline">otobus</Link> ekleyin.
        </p>
      ) : (
        <>
          <ul className="space-y-2">
            {items.map(i => (
              <li key={i.id} className="flex flex-wrap items-center justify-between rounded-xl bg-surface-container-lowest p-4 shadow-sm">
                <div>
                  <p className="text-xs font-semibold uppercase text-on-surface-variant">{VERTICAL_LABEL[i.vertical] ?? i.vertical}</p>
                  <p className="text-sm text-on-surface">{i.label}</p>
                  {i.amount != null && i.currency && <p className="text-sm font-semibold text-primary">{money(i.amount, i.currency)}</p>}
                </div>
                <button onClick={() => saveCart(removeItem(items, i.id))} className="text-sm text-error underline">Kaldir</button>
                {i.identityPending && (
                  <CartIdentity item={i} onChange={inputs => saveCart(items.map(x => (x.id === i.id ? withIdentities(x, inputs) : x)))} />
                )}
              </li>
            ))}
          </ul>
          <div className="rounded-xl bg-surface-container-lowest p-4 shadow-sm space-y-3">
            <div>
              <label className="text-xs text-on-surface-variant" htmlFor="cart-promo">Promosyon kodu</label>
              <input id="cart-promo" value={promo} onChange={e => setPromo(e.target.value)} maxLength={50}
                className="mt-1 w-full rounded-lg bg-surface-container px-3 py-2 text-sm" placeholder="Kod (istege bagli)" />
              <p className="mt-1 text-xs text-on-surface-variant">Kod sepette bir kalemde uygulanir.</p>
            </div>
            {mixed && <p className="text-sm text-error">Sepetteki kalemler farkli para birimlerinde, birlikte satin alinamaz.</p>}
            {totals.map(([cur, amt]) => (
              <p key={cur} className="text-sm text-on-surface">Toplam (indirim oncesi): <span className="font-semibold">{money(amt, cur)}</span></p>
            ))}
            <p className="text-xs text-on-surface-variant">Kesin fiyat satin alirken tedarikcilerden alinir. Tek odeme yapilir, her kalemin ayri QR kodu olur.</p>
            {error && <p className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{error}{licenceErr && <> <Link href={LICENCE_PATH} className="font-medium underline">Ehliyetime git</Link></>}</p>}
            {!identitiesOk && <p className="text-sm text-error">{IDENTITY_NOTE}</p>}
            <button onClick={buy} disabled={busy || mixed || !identitiesOk}
              className="w-full rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary disabled:opacity-50">
              {busy ? 'Isleniyor...' : 'Sepeti satin al'}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
