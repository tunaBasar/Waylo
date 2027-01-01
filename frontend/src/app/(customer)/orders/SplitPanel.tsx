'use client';

import { splitCodeGap } from '@/lib/form-gates';
import { useEffect, useRef, useState } from 'react';
import { ApiError, connectionErrorText, RELOADED_AFTER_DROP_TEXT } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { friendsApi, type Friend } from '@/lib/friends';
import {
  MAX_SPLIT_PARTICIPANTS, MAX_SPLIT_PEOPLE, weightedShares, SPLIT_DEADLINE_NOTE, splitBlockedText, splitErrorText, deadlineCountdown, equalShares,
  shareStatusLabel, splitApi, splitStatusLabel, type SplitShare, type SplitView,
  splitRefundRows, SPLIT_CANCEL_NONE_PAID, SPLIT_CANCEL_REFUND_HEAD, paidShareWaitText,
} from '@/lib/split';
import { HostedPay } from '@/components/HostedPay';
import { ensureInvoiceSaved } from '@/lib/invoice-gate';
import { InvoicePayLabel } from '@/components/InvoicePayLabel';
import { LegalAcceptBox } from '@/components/legal/LegalAcceptBox';
import { focusLegalBox, legalGate } from '@/lib/legal-pay-gate';
import { legalAcceptTexts } from '@/lib/legal-texts';
import { useCheckoutMode } from '@/lib/use-checkout-mode';
import { useT } from '@/lib/i18n-context';
import { TermHelp } from '@/components/TermHelp';
import { ApproxForeign, LiraPaymentNote } from '@/components/i18n/ForeignPrice';

const moneyIn = (locale: string) => (v: number, currency: string) => new Intl.NumberFormat(locale, { style: 'currency', currency, currencyDisplay: 'narrowSymbol' }).format(v);
const btn = 'min-h-11 rounded-xl bg-primary px-3 py-1.5 text-xs font-semibold text-on-primary disabled:opacity-50';
const btn2 = 'min-h-11 rounded-xl bg-surface-container px-3 py-1.5 text-xs font-semibold text-on-surface disabled:opacity-50';
const input = 'rounded-xl bg-surface-container-low px-3 py-2 text-sm text-on-surface';

/** "Hesabi bolustur" for an unpaid order of the owner: friend picker, share preview, 24 h note, confirm. */
export function SplitCreate({ orderId, total, currency, items, onCreated }: { orderId: string; total: number; currency: string; items?: Parameters<typeof splitBlockedText>[0]; onCreated: () => void }) {
  const { t, locale } = useT();
  const money = moneyIn(locale);
  const [open, setOpen] = useState(false);
  // i5-3: the block's title takes the focus on open, Vazgeç returns it to "Hesabı bölüştür"
  const splitTitle = useRef<HTMLParagraphElement | null>(null);
  const splitTrigger = useRef<HTMLButtonElement | null>(null);
  const splitBack = useRef(false);
  useEffect(() => {
    if (open) splitTitle.current?.focus();
    else if (splitBack.current) { splitBack.current = false; splitTrigger.current?.focus(); }
  }, [open]);
  const [friends, setFriends] = useState<Friend[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  // D145: how many people each one pays for (missing = 1), the owner too
  const [parts, setParts] = useState<Record<string, number>>({});
  const [ownerParts, setOwnerParts] = useState(1);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const blockedTr = splitBlockedText(items);
  const blocked = blockedTr ? t(blockedTr) : null;

  const start = () => {
    setOpen(true);
    setMsg(null);
    friendsApi.list().then(r => setFriends(r.data ?? [])).catch((err: unknown) => setMsg(err instanceof ApiError ? t(splitErrorText(err)) : t('Arkadaşlar yüklenemedi')));
  };
  const toggle = (id: string) => setPicked(p => p.includes(id) ? p.filter(x => x !== id) : p.length >= MAX_SPLIT_PARTICIPANTS ? p : [...p, id]);
  const partsOf = (id: string) => parts[id] ?? 1;
  const weights = [ownerParts, ...picked.map(partsOf)];
  const people = weights.reduce((a, b) => a + b, 0);
  const weighted = weights.some(w => w > 1);
  const shares = weighted ? weightedShares(total, weights) : equalShares(total, picked.length);
  const tooMany = people > MAX_SPLIT_PEOPLE;
  const partsSelect = (value: number, set: (n: number) => void, label: string, testId: string) => (
    <select value={value} onChange={e => set(Number(e.target.value))} aria-label={label} data-testid={testId}
      className="min-h-11 rounded-lg border border-outline-variant bg-surface-container-lowest px-2 text-sm text-on-surface">
      {Array.from({ length: 9 }, (_, i) => i + 1).map(n => <option key={n} value={n}>{t('{n} kişi', { n })}</option>)}
    </select>
  );

  const confirm = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await splitApi.create(orderId, picked, ownerParts, Object.fromEntries(picked.map(id => [id, partsOf(id)])));
      setOpen(false);
      setPicked([]);
      setParts({});
      setOwnerParts(1);
      onCreated();
    } catch (err) {
      setMsg(err instanceof ApiError ? t(splitErrorText(err)) : t('Hesap bölüşülemedi'));
    } finally { setBusy(false); }
  };

  if (blocked) return <p className="mt-3 text-xs text-on-surface-variant" data-testid="split-blocked">{blocked}</p>;
  if (!open) {
    return <p className="mt-3"><button ref={splitTrigger} type="button" onClick={start} data-testid="split-open" className={btn2}>{t('Hesabı bölüştür')}</button><TermHelp term="Hesabı bölüştür" /></p>;
  }
  return (
    <div className="mt-3 space-y-2 rounded-xl bg-surface-container p-3" data-testid="split-create">
      <p ref={splitTitle} tabIndex={-1} className="text-sm font-semibold text-on-surface outline-none">{t('Hesabı bölüştür')}</p>
      {friends === null ? (
        !msg && <p className="text-xs text-on-surface-variant">{t('Yükleniyor...')}</p>
      ) : friends.length === 0 ? (
        <p className="text-xs text-on-surface-variant">{t('Bölüşmek için önce Arkadaşlarım sayfasından arkadaş ekleyin.')}</p>
      ) : friends.map(f => (
        <div key={f.userId} className="flex flex-wrap items-center justify-between gap-2">
          <label className="flex items-center gap-2 text-sm text-on-surface">
            <input type="checkbox" checked={picked.includes(f.userId)} onChange={() => toggle(f.userId)} />
            {f.displayName}
          </label>
          {picked.includes(f.userId) && partsSelect(partsOf(f.userId), n => setParts(p => ({ ...p, [f.userId]: n })),
            t('{name} kaç kişi için öder', { name: f.displayName }), 'split-parts')}
        </div>
      ))}
      {picked.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm text-on-surface">{t('Siz')}</span>
          {partsSelect(ownerParts, setOwnerParts, t('Siz kaç kişi için ödersiniz'), 'split-owner-parts')}
        </div>
      )}
      {picked.length > 0 && tooMany && (
        <p className="text-xs text-error" role="alert" data-testid="split-too-many">
          {t('Bölüşmede en fazla {max} kişi olabilir, şu an {n} kişi seçili.', { max: MAX_SPLIT_PEOPLE, n: people })}
        </p>
      )}
      {picked.length > 0 && !tooMany && !weighted && (
        <p className="text-xs text-on-surface-variant" data-testid="split-preview">
          {t('Kişi başı pay')}: {money(shares[shares.length - 1] ?? 0, currency)}
          {shares[0] !== shares[shares.length - 1] && ` ${t('(sizin payınız {currency}, kuruş farkı sizde)', { currency: money(shares[0], currency) })}`}
        </p>
      )}
      {picked.length > 0 && !tooMany && weighted && (
        <ul className="text-xs text-on-surface-variant" data-testid="split-preview">
          <li>{t('Siz, {n} kişi için: {amount}', { n: ownerParts, amount: money(shares[0] ?? 0, currency) })}</li>
          {picked.map((id, i) => (
            <li key={id}>{t('{name}, {n} kişi için: {amount}', { name: friends?.find(f => f.userId === id)?.displayName ?? '', n: partsOf(id), amount: money(shares[i + 1] ?? 0, currency) })}</li>
          ))}
        </ul>
      )}
      <p className="text-xs text-on-surface-variant">{t(SPLIT_DEADLINE_NOTE)}</p>
      <div className="flex gap-2">
        <button type="button" disabled={busy || picked.length === 0 || tooMany} onClick={() => void confirm()} data-testid="split-confirm" className={btn}>{t('Bölüşmeyi başlat')}</button>
        <button type="button" disabled={busy} onClick={() => { splitBack.current = true; setOpen(false); }} className={btn2}>{t('Vazgeç')}</button>
      </div>
      {msg && <p role="alert" className="text-xs text-error">{msg}</p>}
    </div>
  );
}

/** Shares with status, live countdown and the pay / consent / reassign / cancel actions. */
export function SplitPanel({ orderId, verticals = [], split, isOwner, onChanged }: { orderId: string; verticals?: readonly string[]; split: SplitView; isOwner: boolean; onChanged: () => void }) {
  const { user } = useAuth();
  const { t, locale } = useT();
  const money = moneyIn(locale);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [consentFor, setConsentFor] = useState<string | null>(null);
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState('');
  const [friends, setFriends] = useState<Friend[]>([]);
  const [reassignFor, setReassignFor] = useState<string | null>(null);
  /** Share whose intent is HOSTED_PAGE: the customer continues on iyzico's page (IYZICO-CONTRACT 3.5, 3.6). */
  const [hostedFor, setHostedFor] = useState<{ shareId: string; intentId: string } | null>(null);
  /** DECISIONS-3112 6.3: shares whose payer ticked the legal box (each payer for his own share). */
  const [accepted, setAccepted] = useState<Record<string, boolean>>({});
  const acceptFor = (shareId: string) => (v: boolean) => { setAccepted(a => ({ ...a, [shareId]: v })); if (v) setLegalFor(null); };
  /** Share whose pay button was pressed with the box unticked: the reason stays under the box until it is ticked. */
  const [legalFor, setLegalFor] = useState<string | null>(null);
  const legalMissing = (shareId: string) => legalFor === shareId && !accepted[shareId]
    ? <p role="alert" className="basis-full text-xs font-semibold text-error" data-testid="legal-missing">{t(legalAcceptTexts(verticals).required)}</p> : null;
  // the "(TEST ÖDEME)" label belongs to the TEST buttons only
  const testLabel = useCheckoutMode() === 'HOSTED_PAGE' ? '' : ` ${t('(TEST ÖDEME)')}`;

  useEffect(() => { const tick = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(tick); }, []);
  const open = split.status === 'OPEN';
  const [confirmCancel, setConfirmCancel] = useState(false);
  const refunds = splitRefundRows(split.shares);

  const run = async (fn: () => Promise<unknown>, fail: string, after?: () => void) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setMsg(null);
    try { await fn(); after?.(); onChanged(); } catch (err) {
      if (connectionErrorText(err)) { onChanged(); setMsg(t(RELOADED_AFTER_DROP_TEXT)); return; }
      setMsg(err instanceof ApiError ? t(splitErrorText(err)) : t(fail));
    } finally { setBusy(false); inFlight.current = false; }
  };

  const payShare = async (share: SplitShare, consentCode?: string) => legalGate(!!accepted[share.shareId], () => { setLegalFor(share.shareId); focusLegalBox(orderId, share.shareId); })
    && (await ensureInvoiceSaved(orderId)) && run(async () => {
    const intent = (await splitApi.shareIntent(orderId, share.shareId, consentCode)).data;
    if (intent.checkoutMode === 'HOSTED_PAGE') {
      setHostedFor({ shareId: share.shareId, intentId: intent.intentId });
      return;
    }
    const confirmed = (await splitApi.confirm(intent.intentId)).data;
    if (confirmed.status === 'FAILED') throw new ApiError(t('Ödeme başarısız oldu. Tekrar deneyebilirsiniz.'), 402, null);
  }, 'Ödeme başarısız', () => { setConsentFor(null); setCodeSent(false); setCode(''); });

  const openReassign = (shareId: string) => {
    setReassignFor(shareId);
    friendsApi.list().then(r => setFriends(r.data ?? [])).catch(() => setFriends([]));
  };

  return (
    <div className="mt-3 space-y-2 rounded-xl bg-surface-container p-3" data-testid="split-panel">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold text-on-surface">{t('Bölüşülen hesap')}</p>
        <span className="text-xs text-on-surface-variant">{t(splitStatusLabel(split.status))}</span>
      </div>
      {open && <p className="text-xs font-medium text-error" data-testid="split-countdown">{deadlineCountdown(split.deadlineAt, now, t)}</p>}
      {open && (() => {
        const minePaid = split.shares.find(x => x.shareId === split.myShareId && x.status === 'PAID');
        return minePaid ? <p className="text-xs text-on-surface" data-testid="split-paid-wait">{paidShareWaitText(split.deadlineAt, new Intl.NumberFormat(locale, { style: 'currency', currency: minePaid.currency }).format(minePaid.amount), t, locale)}</p> : null;
      })()}
      {split.shares.map(s => {
        const mine = s.shareId === split.myShareId;
        return (
          <div key={s.shareId} className="rounded-lg bg-surface-container-lowest p-2 space-y-1" data-testid="split-share">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm text-on-surface">{mine ? t('Siz') : s.displayName}{(s.parts ?? 1) > 1 && ` (${t('{n} kişi', { n: s.parts ?? 1 })})`} · {money(s.amount, s.currency)}{s.currency === 'TRY' && <> <ApproxForeign amount={s.amount} /></>}</span>
              <span className="text-xs text-on-surface-variant">{t(shareStatusLabel(s.status))}</span>
            </div>
            {s.status === 'PAID' && s.paidByDisplayName && s.paidByDisplayName !== s.displayName && (
              <p className="text-xs text-on-surface-variant">{t('Ödeyen')}: {s.paidByDisplayName}</p>
            )}
            {open && (
              <div className="flex flex-wrap gap-2">
                {mine && s.status === 'ACCEPTED' && testLabel && <div className="basis-full"><LiraPaymentNote /></div>}
                {mine && s.status === 'ACCEPTED' && <div className="basis-full"><LegalAcceptBox orderId={orderId} verticals={verticals} shareId={s.shareId} onChange={acceptFor(s.shareId)} /></div>}
                {mine && s.status === 'ACCEPTED' && legalMissing(s.shareId)}
                {mine && s.status === 'ACCEPTED' && (
                  <button type="button" disabled={busy} onClick={() => void payShare(s)} data-testid="split-pay-mine" className={btn}><InvoicePayLabel orderId={orderId} suffix={testLabel}>{`${t('Payımı öde')}${testLabel}`}</InvoicePayLabel></button>
                )}
                {!mine && (s.status === 'ACCEPTED' || s.status === 'INVITED') && (
                  <button type="button" disabled={busy} onClick={() => { setConsentFor(s.shareId); setCodeSent(false); setCode(''); setMsg(null); }}
                    data-testid="split-pay-other" className={btn2}>{t('Başkasının payını öde')}</button>
                )}
                {isOwner && s.status === 'DECLINED' && (
                  <button type="button" disabled={busy} onClick={() => openReassign(s.shareId)} data-testid="split-reassign-open" className={btn2}>{t('Payı başka birine ver')}</button>
                )}
              </div>
            )}
            {consentFor === s.shareId && (
              <div className="space-y-1" data-testid="split-consent">
                {!codeSent ? (
                  <>
                    <p className="text-xs text-on-surface-variant">{t('{name} kişisine 6 haneli onay kodu gönderilir. Kodu ondan isteyin.', { name: s.displayName })}</p>
                    <button type="button" disabled={busy} className={btn}
                      onClick={() => void run(() => splitApi.requestConsent(orderId, s.shareId), 'Kod istenemedi', () => setCodeSent(true))}>{t('Kod iste')}</button>
                  </>
                ) : (
                  <>
                  <p className="text-xs text-on-surface-variant" data-testid="split-code-sent">{t('Kod arkadaşının bildirimlerine ve e-postasına gönderildi. Kodu ondan iste.')}</p>
                  <LegalAcceptBox orderId={orderId} verticals={verticals} shareId={s.shareId} onChange={acceptFor(s.shareId)} />
                  {legalMissing(s.shareId)}
                  <div className="flex flex-wrap items-center gap-2">
                    <input id={`split-code-${s.shareId}`} inputMode="numeric" maxLength={6} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))}
                      placeholder={t('6 haneli kod')} aria-label={t('Onay kodu')} data-testid="split-code" className={`w-32 ${input}`} />
                    <button type="button" disabled={busy} onClick={() => {
                      // dead buttons: pressable; an incomplete code is named and the field gets the focus
                      if (splitCodeGap(code)) { setMsg(t(splitCodeGap(code) as string)); document.getElementById(`split-code-${s.shareId}`)?.focus(); return; }
                      void payShare(s, code.trim());
                    }} data-testid="split-code-pay" className={btn}>{`${t('Öde')}${testLabel}`}</button>
                  </div>
                  </>
                )}
                <button type="button" onClick={() => setConsentFor(null)} className="text-xs text-primary underline">{t('Vazgeç')}</button>
              </div>
            )}
            {hostedFor?.shareId === s.shareId && (
              <HostedPay className="space-y-2" createIntent={async () => hostedFor.intentId} />
            )}
            {reassignFor === s.shareId && (
              <div className="flex flex-wrap gap-2" data-testid="split-reassign">
                {user && <button type="button" disabled={busy} className={btn2}
                  onClick={() => void run(() => splitApi.reassign(orderId, s.shareId, String(user.id)), 'Atanamadı', () => setReassignFor(null))}>{t('Ben ödeyeyim')}</button>}
                {friends.map(f => (
                  <button key={f.userId} type="button" disabled={busy} className={btn2}
                    onClick={() => void run(() => splitApi.reassign(orderId, s.shareId, f.userId), 'Atanamadı', () => setReassignFor(null))}>{f.displayName}</button>
                ))}
              </div>
            )}
          </div>
        );
      })}
      {open && isOwner && !confirmCancel && (
        <button type="button" disabled={busy} data-testid="split-cancel" className={`${btn2} text-error`}
          onClick={() => setConfirmCancel(true)}>{t('Bölüşmeyi ve siparişi iptal et')}</button>
      )}
      {((open && isOwner && confirmCancel) || (split.status === 'CANCELLED' && refunds.length > 0)) && (
        <div className="space-y-1 text-sm text-on-surface" data-testid="split-cancel-refunds">
          <p className="font-semibold">{refunds.length > 0 ? t(SPLIT_CANCEL_REFUND_HEAD) : t(SPLIT_CANCEL_NONE_PAID)}</p>
          {refunds.map((r, i) => <p key={i}>{`${r.name}: ${money(r.amount, r.currency)}`}</p>)}
        </div>
      )}
      {open && isOwner && confirmCancel && (
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} data-testid="split-cancel-confirm" className={`${btn2} text-error`}
            onClick={() => void run(() => splitApi.cancel(orderId), 'İptal edilemedi', () => setConfirmCancel(false))}>{t('İptali onayla')}</button>
          <button type="button" disabled={busy} className={btn2} onClick={() => setConfirmCancel(false)}>{t('Vazgeç')}</button>
        </div>
      )}
      {msg && <p role="alert" className="text-xs text-error">{msg}</p>}
    </div>
  );
}