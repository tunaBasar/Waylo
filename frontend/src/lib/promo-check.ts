'use client';

import { useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { unwrapBody } from '@/lib/unwrap';
import { checkoutErrorSentence } from '@/lib/checkout-errors';

/** i1: answer of POST /api/pricing/promo-check (pricing-service QuoteService.checkCode). */
export interface PromoCheck { code: string; vertical: string; scopedToCompany: boolean; personal: boolean }
export type PromoState = { status: 'idle' | 'checking' } | { status: 'ok'; check: PromoCheck } | { status: 'error'; text: string };

/**
 * Checks the entered code 600 ms after the last key (signed in only, nothing is reserved). The order still decides;
 * a code only one company accepts says so. An unreachable check stays silent: the order gives the answer then.
 */
export function usePromoCheck(code: string, verticals: string[], grossAmount: number, signedIn: boolean): PromoState {
  const [state, setState] = useState<PromoState>({ status: 'idle' });
  const key = `${code}|${verticals.join(',')}|${grossAmount}|${signedIn}`;
  useEffect(() => {
    const active = !!code && signedIn && verticals.length > 0;
    let alive = true;
    // not inside the effect body itself: a state set there renders the page twice (react-hooks/set-state-in-effect)
    const start = setTimeout(() => { if (alive) setState({ status: active ? 'checking' : 'idle' }); }, 0);
    const timer = !active ? undefined : setTimeout(() => {
      api.post<PromoCheck>('/api/pricing/promo-check', { promoCode: code, verticals, grossAmount })
        .then(r => { const c = unwrapBody<PromoCheck>(r); if (alive && c) setState({ status: 'ok', check: c }); })
        .catch((e: unknown) => {
          if (!alive) return;
          if (e instanceof ApiError && e.status === 422) setState({ status: 'error', text: checkoutErrorSentence(e.code, e.status) });
          else setState({ status: 'idle' });
        });
    }, 600);
    return () => { alive = false; clearTimeout(start); clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return state;
}

/** The line under the code field. */
export function promoStateText(s: PromoState): string | null {
  if (s.status === 'checking') return 'Kod kontrol ediliyor…';
  if (s.status === 'error') return s.text;
  if (s.status === 'ok') return s.check.scopedToCompany
    ? 'Kod geçerli. Yalnız kampanyadaki işletmenin ürününde uygulanır, sipariş oluşturulurken kesinleşir.'
    : 'Kod geçerli, sipariş oluşturulurken uygulanır.';
  return null;
}
