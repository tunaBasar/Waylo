import { useEffect, useState } from 'react';
import { api, ApiError } from '@/api';
import { checkoutErrorSentence } from './checkoutErrors';

/** i1: answer of POST /api/pricing/promo-check (pricing-service QuoteService.checkCode). Same as the web (lib/promo-check). */
export interface PromoCheck { code: string; vertical: string; scopedToCompany: boolean; personal: boolean }
export type PromoState = { status: 'idle' | 'checking' } | { status: 'ok'; check: PromoCheck } | { status: 'error'; text: string };

/** Checks the entered code 600 ms after the last key (signed in only, nothing reserved); an unreachable check stays silent. */
export function usePromoCheck(code: string, verticals: string[], grossAmount: number, signedIn: boolean): PromoState {
  // the answer is kept with the key it belongs to; anything else is derived, so no state is set inside the effect body
  const [answer, setAnswer] = useState<{ key: string; state: PromoState } | null>(null);
  const key = `${code}|${verticals.join(',')}|${grossAmount}|${signedIn}`;
  const active = !!code && signedIn && verticals.length > 0;
  useEffect(() => {
    if (!active) return;
    let alive = true;
    const timer = setTimeout(() => {
      api.post<PromoCheck>('/api/pricing/promo-check', { promoCode: code, verticals, grossAmount })
        .then((r) => { if (alive && r) setAnswer({ key, state: { status: 'ok', check: r } }); })
        .catch((e: unknown) => {
          if (!alive) return;
          setAnswer({ key, state: e instanceof ApiError && e.status === 422
            ? { status: 'error', text: checkoutErrorSentence(e.code, e.status) } : { status: 'idle' } });
        });
    }, 600);
    return () => { alive = false; clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  if (!active) return { status: 'idle' };
  return answer?.key === key ? answer.state : { status: 'checking' };
}

export function promoStateText(s: PromoState): string | null {
  if (s.status === 'checking') return 'Kod kontrol ediliyor…';
  if (s.status === 'error') return s.text;
  if (s.status === 'ok') return s.check.scopedToCompany
    ? 'Kod geçerli. Yalnız kampanyadaki işletmenin ürününde uygulanır, sipariş oluşturulurken kesinleşir.'
    : 'Kod geçerli, sipariş oluşturulurken uygulanır.';
  return null;
}
