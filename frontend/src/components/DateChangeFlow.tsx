'use client';

// CHANGE-DATE-CONTRACT (D138), one path: the line on hotel, search, cart and payment pages and, on the orders page, the
// automatic link of the created order plus step 2. Texts and rules: lib/date-change-flow.ts.
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { usePathname } from 'next/navigation';
import { api, ApiError } from '@/lib/api';
import { useT } from '@/lib/i18n-context';
import {
  DATE_CHANGE_CONFIRM, DATE_CHANGE_DONE, DATE_CHANGE_KEY, DATE_CHANGE_LINE, DATE_CHANGE_PAY_FIRST, DATE_CHANGE_STEP2, clearDateChange, dateChangeShownOn,
  dateChangeInstead, dateChangeMismatch, orderToLink, readDateChange, saveDateChange, type ActiveDateChange,
} from '@/lib/date-change-flow';
import type { DateChangeOptions, DateChangeView } from '@/lib/rebook';

const enc = encodeURIComponent;
const btn = 'min-h-11 rounded-xl px-4 py-2 text-sm font-semibold active:scale-[0.98] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';

const subscribe = (f: () => void) => {
  window.addEventListener(DATE_CHANGE_KEY, f);
  window.addEventListener('storage', f);
  return () => { window.removeEventListener(DATE_CHANGE_KEY, f); window.removeEventListener('storage', f); };
};
const snapshot = () => (typeof window === 'undefined' ? null : window.sessionStorage.getItem(DATE_CHANGE_KEY));

/** The remembered date change of this tab, live across pages. */
export function useActiveDateChange(): ActiveDateChange | null {
  const raw = useSyncExternalStore(subscribe, snapshot, () => null);
  return useMemo(() => (raw ? readDateChange({ getItem: () => raw, setItem: () => {}, removeItem: () => {} }) : null), [raw]);
}

/** "Tarih değiştiriyorsunuz: Mavi Konak Kaş, 22-25 Ocak" with "Vazgeç", on the pages of the way (customer layout). */
export function DateChangeBar() {
  const { t, locale } = useT();
  const path = usePathname();
  const active = useActiveDateChange();
  if (!active || !dateChangeShownOn(path)) return null;
  const instead = dateChangeInstead(active, locale, t);
  return (
    <div role="status" data-testid="date-change-bar"
      className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-primary/40 bg-primary-container/40 p-3 text-sm text-on-surface">
      <span aria-hidden="true" className="material-symbols-outlined text-primary text-[20px]">event_repeat</span>
      <p className="min-w-0 flex-1 font-medium">{t(DATE_CHANGE_LINE, { label: active.label })}
        {instead && <span className="block font-semibold" data-testid="date-change-instead">{instead}</span>}</p>
      <button type="button" data-testid="date-change-bar-exit" onClick={() => clearDateChange()}
        className={`${btn} border border-outline bg-surface text-on-surface`}>{t('Vazgeç')}</button>
    </div>
  );
}

/**
 * y3-isitme-engelli-2: before any payment inside a date change, the days of this offer or cart item against the days
 * the customer chose. Returns the stopping sentence (shown by the caller, which also disables its pay button) or null.
 */
export function useDateChangeMismatch(vertical: string, from: string | null | undefined, to: string | null | undefined): string | null {
  const { t, locale } = useT();
  const active = useActiveDateChange();
  return dateChangeMismatch(active, vertical, from, to, locale, t);
}

/** The stopping sentence in one place (role=alert). */
export function DateChangeMismatch({ text }: { text: string | null }) {
  if (!text) return null;
  return <p role="alert" data-testid="date-change-mismatch" className="rounded-xl bg-error-container p-3 text-sm font-semibold text-on-error-container">{text}</p>;
}

/** Hotel page: the address is the truth, so the chosen days follow the stay of the address while a change is active. */
export function useDateChangeWanted(vertical: string, from: string | null, to: string | null): void {
  const active = useActiveDateChange();
  useEffect(() => {
    if (!active || active.vertical !== vertical || active.newOrderId || !from || !to) return;
    if (active.wantFrom === from && active.wantTo === to) return;
    saveDateChange({ ...active, wantFrom: from, wantTo: to });
  }, [active, vertical, from, to]);
}

/**
 * Orders page: links the order just created (?created=) to the remembered old item, then shows step 1 (pay) or step 2
 * ("Eski rezervasyonu iptal et, X TL iade"). A failed link leaves the manual way on the old order and says why.
 */
export function DateChangeSteps({ created, changes, money, onChanged }: {
  created: { id: string; items?: { vertical: string }[] | null } | null; changes: DateChangeView[]; money: (v: number, currency: string) => string; onChanged: () => void;
}) {
  const { t } = useT();
  const active = useActiveDateChange();
  const [msg, setMsg] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refund, setRefund] = useState<number | null>(null);
  const [seen, setSeen] = useState<number | null>(null);
  const [asking, setAsking] = useState(false);

  const target = orderToLink(active, created);
  const tried = useRef<string | null>(null);
  useEffect(() => {
    if (!active || !target || tried.current === target) return;
    tried.current = target;
    // no cancel on unmount: a link that reached the server is remembered in the tab either way
    api.post<DateChangeView>(`/api/orders/${enc(active.oldOrderId)}/items/${enc(active.oldItemId)}/date-change`, { newOrderId: target })
      .then(r => { saveDateChange({ ...active, newOrderId: target, changeId: r.data?.id ?? null }); onChanged(); })
      .catch((e: unknown) => {
        setMsg(e instanceof ApiError ? e.message : t('Yeni sipariş eski rezervasyona bağlanamadı. Eski siparişinizden elle seçebilirsiniz.'));
        clearDateChange();
      });
  }, [active, target, onChanged, t]);

  const change = active?.newOrderId ? changes.find(c => c.oldItemId === active.oldItemId && c.newOrderId === active.newOrderId) ?? null : null;
  const loadRefund = useCallback(async () => {
    if (!active) return;
    const o = (await api.get<DateChangeOptions>(`/api/orders/${enc(active.oldOrderId)}/items/${enc(active.oldItemId)}/date-change`)).data;
    setRefund(o.refund ?? 0);
    return o.refund ?? 0;
  }, [active]);
  const paid = !!change?.newOrderPaid;
  useEffect(() => {
    // the refund arrives after the request (setState after await), never in the effect body itself
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (paid && refund === null) loadRefund().catch(() => { /* the button stays, the server answers with the amount */ });
  }, [paid, refund, loadRefund]);

  if (done) return <p role="status" data-testid="date-change-done" className="rounded-xl bg-surface-container p-3 text-sm text-on-surface">{t(DATE_CHANGE_DONE)}</p>;
  if (msg) return <p role="alert" data-testid="date-change-link-error" className="rounded-xl bg-error-container p-3 text-sm text-on-error-container">{msg}</p>;
  if (!active || !change) return null;

  const complete = async () => {
    setBusy(true); setMsg(null);
    try {
      await api.post(`/api/orders/date-changes/${enc(change.id)}/complete`, { seenRefund: seen ?? refund });
      clearDateChange();
      setDone(true);
      onChanged();
    } catch (e) {
      if (e instanceof ApiError && e.code === 'DATE_CHANGE_COST_CHANGED') {
        const fresh = await loadRefund().catch(() => null);
        if (fresh !== null && fresh !== undefined) setSeen(fresh);
      } else {
        setMsg(e instanceof ApiError ? e.message : t('İşlem yapılamadı.'));
      }
    } finally { setBusy(false); }
  };

  return (
    <section data-testid="date-change-steps" aria-label={t('Tarih değişikliği')}
      className="space-y-2 rounded-xl border border-primary/40 bg-surface-container p-3 text-sm text-on-surface">
      {!paid ? <p>{t(DATE_CHANGE_PAY_FIRST)}</p> : (
        <>
          {seen !== null && <p data-testid="date-change-new-refund" className="text-error">{t('İade tutarı değişti. Yeni tutarı onaylayın.')}</p>}
          {asking ? (
            <div className="space-y-2" data-testid="date-change-step2-confirm">
              <p className="font-semibold">{t(DATE_CHANGE_CONFIRM, { label: active.label, refund: money(seen ?? refund ?? 0, active.currency) })}</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={busy} data-testid="date-change-step2-yes" onClick={() => void complete()}
                  className={`${btn} bg-error text-on-error`}>{busy ? t('İşleniyor...') : t('Evet, eski rezervasyonu iptal et')}</button>
                <button type="button" disabled={busy} onClick={() => setAsking(false)}
                  className={`${btn} border border-outline bg-surface text-on-surface`}>{t('Vazgeç')}</button>
              </div>
            </div>
          ) : (
            <button type="button" disabled={busy || refund === null} data-testid="date-change-step2" onClick={() => setAsking(true)}
              className={`${btn} bg-error text-on-error`}>
              {t(DATE_CHANGE_STEP2, { refund: money(seen ?? refund ?? 0, active.currency) })}
            </button>
          )}
        </>
      )}
    </section>
  );
}
