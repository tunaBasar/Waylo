'use client';

// CHANGE-DATE-CONTRACT (D138): "Tarihi değiştir" on a paid HOTEL, CAR or BUS item. Every step is a press, nothing is automatic.
import { useEffect, useId, useRef, useState } from 'react';
import { announce } from '@/lib/a11y';
import Link from 'next/link';
import { DateField } from '@/components/calendar/DateField';
import { api, ApiError } from '@/lib/api';
import { useT } from '@/lib/i18n-context';
import {
  DATE_CHANGE_OLD_VALID, DATE_CHANGE_OVERLAP, DATE_CHANGE_PROMO, DATE_CHANGE_REASON, DATE_CHANGE_REFUND_LINE, DATE_CHANGE_STEPS,
  linkableOrders, type DateChangeOptions, type DateChangeView, type RebookItem,
} from '@/lib/rebook';
import { DATE_CHANGE_CONFIRM, dateChangeLabel, keepNights, rebookHref, saveDateChange, type DateChangeItem } from '@/lib/date-change-flow';

interface LinkOrder { id: string; status: string; totalAmount?: number; items?: { vertical: string; description?: string }[] | null }

const enc = encodeURIComponent;
const btn = 'min-h-11 rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-50';

export function DateChangePanel({ orderId, item, orders, openChange, money, onChanged }: {
  orderId: string; item: RebookItem & DateChangeItem & { currency?: string }; orders: LinkOrder[]; openChange: DateChangeView | null;
  money: (v: number) => string; onChanged: () => void;
}) {
  const { t, locale } = useT();
  const [opt, setOpt] = useState<DateChangeOptions | null>(null);
  const [pick, setPick] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [seen, setSeen] = useState<number | null>(null);
  // i4-cift-3: the old booking is cancelled only after one question with its name, days and the exact refund
  const [ask, setAsk] = useState<number | null>(null);
  // i4-cift-3: the new days are chosen here and travel to the hotel page (old days until changed)
  const uid = useId();
  // blowfish F7: the block that replaces the pressed button gets the focus, never the page body
  const blockRef = useRef<HTMLDivElement>(null);
  // i5-3: Vazgeç gives the focus back to "Tarihi değiştir"
  const triggerRef = useRef<HTMLButtonElement>(null);
  const back = useRef(false);
  useEffect(() => { if (!opt && back.current) { back.current = false; triggerRef.current?.focus(); } }, [opt]);
  const shown = opt ? 'opt' : ask !== null ? 'ask' : '';
  useEffect(() => { if (shown) blockRef.current?.focus(); }, [shown]);
  const [newIn, setNewIn] = useState(item.checkIn ?? '');
  const [newOut, setNewOut] = useState(item.checkOut ?? '');
  const run = async (f: () => Promise<unknown>) => {
    setBusy(true); setMsg(null);
    try { await f(); } catch (e) {
      if (e instanceof ApiError && e.code === 'DATE_CHANGE_COST_CHANGED') {
        const o = (await api.get<DateChangeOptions>(`/api/orders/${enc(orderId)}/items/${enc(item.id)}/date-change`)).data;
        setSeen(o.refund ?? 0);
        setAsk(o.refund ?? 0);
      }
      setMsg(e instanceof ApiError ? e.message : t('İşlem yapılamadı.'));
    } finally { setBusy(false); }
  };

  if (openChange) {
    return (
      <div className="mt-1 space-y-1 rounded-lg bg-surface-container p-3" data-testid="date-change-open">
        <p className="font-semibold text-on-surface">{t(DATE_CHANGE_OLD_VALID)}</p>
        {!openChange.newOrderPaid && <p>{t('Yeni rezervasyonu ödediğinizde eskisini buradan iptal edebilirsiniz.')}</p>}
        {seen !== null && <p data-testid="date-change-new-refund">{t(DATE_CHANGE_REFUND_LINE, { refund: money(seen) })}</p>}
        {ask !== null ? (
          <div ref={blockRef} tabIndex={-1} aria-busy={busy} className="space-y-2 outline-none" data-testid="date-change-confirm-block">
            <p className="font-semibold text-on-surface">{t(DATE_CHANGE_CONFIRM, { label: dateChangeLabel(item, locale), refund: money(ask) })}</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy} data-testid="date-change-complete-confirm" className={`${btn} bg-error text-on-error`}
                onClick={() => void run(async () => {
                  await api.post(`/api/orders/date-changes/${enc(openChange.id)}/complete`, { seenRefund: ask });
                  setAsk(null);
                  onChanged();
                })}>{busy ? t('İşleniyor...') : t('Evet, eski rezervasyonu iptal et')}</button>
              <button type="button" disabled={busy} onClick={() => setAsk(null)} className={`${btn} bg-surface-container-lowest text-on-surface`}>{t('Vazgeç')}</button>
            </div>
          </div>
        ) : (
        <div className="flex flex-wrap gap-2">
          {openChange.newOrderPaid && (
            <button type="button" disabled={busy} data-testid="date-change-complete" className={`${btn} bg-error text-on-error`}
              onClick={() => void run(async () => {
                const o = (await api.get<DateChangeOptions>(`/api/orders/${enc(orderId)}/items/${enc(item.id)}/date-change`)).data;
                setAsk(o.refund ?? 0);
              })}>{t('Eski rezervasyonu iptal et')}</button>
          )}
          <button type="button" disabled={busy} data-testid="date-change-keep" className={`${btn} bg-surface-container-lowest text-on-surface`}
            onClick={() => void run(async () => { await api.post(`/api/orders/date-changes/${enc(openChange.id)}/keep`, {}); onChanged(); })}>
            {t('İkisini de tut')}</button>
        </div>
        )}
        {msg && <p role="alert" className="text-error" data-testid="date-change-msg">{msg}</p>}
      </div>
    );
  }

  if (!opt) {
    return (
      <button ref={triggerRef} type="button" disabled={busy} data-testid="date-change" className={`${btn} mt-1 border border-outline text-on-surface`}
        onClick={() => void run(async () => {
          setOpt((await api.get<DateChangeOptions>(`/api/orders/${enc(orderId)}/items/${enc(item.id)}/date-change`)).data);
        })}>{busy ? t('İşleniyor...') : t('Tarihi değiştir')}</button>
    );
  }

  const choices = linkableOrders(orders, orderId, item.vertical, []);
  return (
    <div ref={blockRef} tabIndex={-1} aria-busy={busy} className="mt-1 space-y-2 rounded-lg bg-surface-container p-3 outline-none" data-testid="date-change-block">
      {!opt.eligible ? (
        <>
          <p>{t(DATE_CHANGE_REASON[opt.reason ?? ''] ?? DATE_CHANGE_REASON.NOT_CANCELLABLE)}</p>
          {opt.reason !== 'CANCELLED' && opt.reason !== 'STARTED' && (
            <button type="button" disabled={busy} data-testid="date-change-support" className={`${btn} border border-outline text-on-surface`}
            onClick={() => void run(async () => {
              await api.post('/api/me/support-cases', { orderId, orderItemId: item.id, topic: 'DATE_CHANGE', subject: t('Tarih değişikliği'), message: t('Tarihi değiştir') });
              setMsg(t('Tarih değişikliği talebi açıldı.'));
            })}>{t('Destek talebi aç')}</button>
          )}
        </>
      ) : (
        <>
          <p>{t(DATE_CHANGE_STEPS)}</p>
          <p className="font-semibold text-on-surface" data-testid="date-change-refund">{t(DATE_CHANGE_REFUND_LINE, { refund: money(opt.refund ?? 0) })}</p>
          {opt.promoCode && <p data-testid="date-change-promo">{t(DATE_CHANGE_PROMO)}</p>}
          {item.vertical === 'HOTEL' && <p className="text-xs">{t(DATE_CHANGE_OVERLAP)}</p>}
          {/* D138 one path: the search remembers this item; the new order links by itself on the orders page */}
          {item.vertical === 'HOTEL' && (
            <div className="grid grid-cols-2 gap-2" data-testid="date-change-new-dates">
              <DateField kind="travel" label={t('Yeni giriş')} id={`${uid}-in`} value={newIn} onChange={v => { setNewIn(v); if (v && (!newOut || newOut <= v)) setNewOut(keepNights(newIn || item.checkIn || '', newOut || item.checkOut || '', v)); }} />
              <DateField kind="travel" label={t('Yeni çıkış')} id={`${uid}-out`} value={newOut} onChange={setNewOut} min={newIn || undefined} />
            </div>
          )}
          <Link href={rebookHref(item, { checkIn: newIn, checkOut: newOut })} className="inline-flex min-h-11 items-center text-primary underline" data-testid="date-change-search"
            onClick={() => saveDateChange({ oldOrderId: orderId, oldItemId: item.id, vertical: item.vertical, label: dateChangeLabel(item, locale), currency: item.currency ?? 'TRY',
              // y3-isitme-engelli-2: the old and the chosen days, compared on the offer and the cart before any payment
              oldFrom: (item.vertical === 'HOTEL' ? item.checkIn : item.pickupAt) ?? null, oldTo: (item.vertical === 'HOTEL' ? item.checkOut : item.returnAt) ?? null,
              wantFrom: item.vertical === 'HOTEL' && newIn && newOut > newIn ? newIn : null, wantTo: item.vertical === 'HOTEL' && newIn && newOut > newIn ? newOut : null })}>
            {t('Yeni tarih ara')}</Link>
          {choices.length > 0 && <p className="text-xs">{t('Yeni rezervasyonu zaten yaptıysanız buradan seçebilirsiniz.')}</p>}
          {choices.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <select value={pick} onChange={e => setPick(e.target.value)} data-testid="date-change-pick" aria-label={t('Yeni rezervasyon')}
                className="min-h-11 rounded-xl border border-outline bg-surface px-3">
                <option value="">{t('Yeni rezervasyonu seçin')}</option>
                {choices.map(o => <option key={o.id} value={o.id}>{o.items?.find(i => i.vertical === item.vertical)?.description ?? o.id.slice(0, 8)}{o.totalAmount != null ? ` · ${money(o.totalAmount)}` : ''}</option>)}
              </select>
              <button type="button" disabled={busy || !pick} data-testid="date-change-start" className={`${btn} bg-primary text-on-primary`}
                onClick={() => void run(async () => {
                  await api.post(`/api/orders/${enc(orderId)}/items/${enc(item.id)}/date-change`, { newOrderId: pick });
                  announce(t('Yeni rezervasyon bağlandı. Eski rezervasyonun iptali için sorulacaksınız.'));
                  onChanged();
                })}>{t('Bağla')}</button>
            </div>
          )}
        </>
      )}
      <button type="button" onClick={() => { back.current = true; setOpt(null); setMsg(null); }} className={`${btn} bg-surface-container-lowest text-on-surface`}>{t('Vazgeç')}</button>
      {msg && <p role="alert" className="text-error" data-testid="date-change-msg">{msg}</p>}
    </div>
  );
}
