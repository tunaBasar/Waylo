'use client';

import { DateField } from '@/components/calendar/DateField';

import { useCallback, useEffect, useState } from 'react';
import { usePartner } from '@/lib/partner-context';
import {
  BANK_STATUS_LABEL, BANK_STATUS_TONE, ESCROW_STATE_LABEL, PAYOUT_BLOCKED_LABEL, PAYOUT_STATUS_LABEL, PAYOUT_STATUS_TONE,
  ibanProblem, isValidTrIban, parseAmountInput, partnerApi, partnerErrorMessage, payoutErrorMessage, toAmount, validatePayoutAmount,
  type PartnerBankAccount, type PartnerEarnings, type PartnerPayout, type PartnerPayoutBalance, type PayoutCurrencyBalance,
} from '@/lib/partner';
import { ApiError } from '@/lib/api';
import { formatTrAmountInput } from '@/lib/amount';
import { formatMoney } from '@/lib/partner-car';
import { canViewFinance, FINANCE_FORBIDDEN_TEXT } from '@/lib/partner-permissions';
import { formatDate } from '@/lib/utils';
import { useSingleFlight } from '@/lib/use-single-flight';
import { Button, Card, EmptyState, Field, inputClass, LoadingRows, PageHeader, StatusPill } from '@/components/partner/ui';
import { PayoutProfileSection } from '@/components/partner/PayoutProfileSection';
import { settlementLines } from '@/lib/payout-profile';
import { withholdingLine, withholdingTotalLine } from '@/lib/withholding';

const VERTICAL_LABEL: Record<string, string> = { HOTEL: 'Otel', CAR: 'Araç', FLIGHT: 'Uçuş', BUS: 'Otobüs' };

function money(value: number | string | null | undefined, currency: string | null | undefined): string {
  if (value == null) return '';
  return currency ? formatMoney(toAmount(value), currency) : toAmount(value).toFixed(2);
}

interface PayoutState {
  balance: PartnerPayoutBalance | null;
  payouts: PartnerPayout[];
  bank: PartnerBankAccount | null;
  error: string | null;
}

export default function PartnerEarningsGate() {
  const { membership, loading } = usePartner();
  if (loading) return <LoadingRows />;
  if (!canViewFinance(membership)) {
    return <EmptyState icon="lock" title="Erişim yok" description={FINANCE_FORBIDDEN_TEXT} />;
  }
  return <PartnerEarningsPage />;
}

function PartnerEarningsPage() {
  const { organizationId, membership, loading: workspaceLoading } = usePartner();
  const isOwner = !!membership?.roles.some(r => r.role === 'ORGANIZATION_OWNER');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const key = `${organizationId}|${from}|${to}`;
  const [result, setResult] = useState<{ key: string; data: PartnerEarnings | null; error: string | null } | null>(null);
  const [payout, setPayout] = useState<{ org: string; state: PayoutState } | null>(null);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!organizationId) return;
    let alive = true;
    partnerApi.earnings(organizationId, { from, to })
      .then(res => { if (alive) setResult({ key, data: res.data, error: null }); })
      .catch(e => { if (alive) setResult({ key, data: null, error: partnerErrorMessage(e, 'Kazançlar yüklenemedi') }); });
    return () => { alive = false; };
  }, [organizationId, from, to, key]);

  const loadPayouts = useCallback(async (org: string): Promise<PayoutState> => {
    const [bal, list, bank] = await Promise.allSettled([
      partnerApi.payoutBalance(org),
      partnerApi.payouts(org, { page: 0, size: 20 }),
      partnerApi.bankAccount(org),
    ]);
    const bankMissing = bank.status === 'rejected' && bank.reason instanceof ApiError && bank.reason.status === 404;
    const firstError = [bal, list, bank].find(r => r.status === 'rejected' && !(r === bank && bankMissing)) as PromiseRejectedResult | undefined;
    return {
      balance: bal.status === 'fulfilled' ? bal.value.data : null,
      payouts: list.status === 'fulfilled' ? list.value.data.items : [],
      bank: bank.status === 'fulfilled' ? bank.value.data : null,
      error: firstError ? payoutErrorMessage(firstError.reason, 'Ödeme bilgileri yüklenemedi') : null,
    };
  }, []);

  const refreshPayouts = useCallback(async (org: string) => {
    const state = await loadPayouts(org);
    setPayout({ org, state });
  }, [loadPayouts]);

  useEffect(() => {
    if (!organizationId) return;
    let alive = true;
    void loadPayouts(organizationId).then(state => { if (alive) setPayout({ org: organizationId, state }); });
    return () => { alive = false; };
  }, [organizationId, loadPayouts]);

  const loading = result?.key !== key;
  const data = result?.key === key ? result.data : null;
  const error = result?.key === key ? result.error : null;
  const ps = payout && payout.org === organizationId ? payout.state : null;

  if (workspaceLoading) return <LoadingRows />;

  const rowCurrency = (r: { currency?: string | null }) => r.currency ?? data?.currency ?? (data?.totalsByCurrency.length === 1 ? data.totalsByCurrency[0].currency : null);

  return (
    <div className="space-y-space-lg">
      <PageHeader title="Kazançlar" subtitle="Komisyon sonrası net kazancınız" />

      {notice && (
        <p className={`rounded-lg px-3 py-2 text-sm ${notice.tone === 'ok' ? 'bg-success-container text-on-success-container' : 'bg-error-container text-on-error-container'}`}>{notice.text}</p>
      )}

      <p className="text-xs text-on-surface-variant">Ödemeler platform yöneticisi tarafından onaylanır. Ödeme banka havalesiyle manuel yapılır, sistem üzerinden otomatik para hareketi olmaz.</p>

      {!ps ? <LoadingRows /> : (
        <>
          {ps.error && <EmptyState icon="error" title="Ödeme bilgileri yüklenemedi" description={ps.error} />}
          {ps.balance && ps.balance.balances.length > 0 && (
            <div className="space-y-3">
              {ps.balance.balances.map(b => (
                <BalanceBlock key={b.currency} b={b} orgId={organizationId!} owner={isOwner}
                  onDone={async msg => { setNotice({ tone: 'ok', text: msg }); await refreshPayouts(organizationId!); }}
                  onError={text => setNotice({ tone: 'err', text })} />
              ))}
              {ps.balance.holdbackDays > 0 && (
                <p className="text-xs text-on-surface-variant">Serbest bırakılan tutarlar {ps.balance.holdbackDays} gün sonra çekilebilir olur.</p>
              )}
            </div>
          )}

          <PayoutProfileSection key={organizationId} orgId={organizationId!} owner={isOwner} />

          <BankSection bank={ps.bank} orgId={organizationId!} owner={isOwner}
            onDone={async msg => { setNotice({ tone: 'ok', text: msg }); await refreshPayouts(organizationId!); }}
            onError={text => setNotice({ tone: 'err', text })} />

          <Card className="p-4">
            <h3 className="mb-3 font-semibold text-on-surface">Ödeme geçmişi</h3>
            {ps.payouts.length === 0 ? <p className="text-sm text-on-surface-variant">Henüz ödeme talebi yok.</p> : (
              <div className="space-y-2">
                {ps.payouts.map(p => (
                  <PayoutRow key={p.id} p={p} owner={isOwner} orgId={organizationId!}
                    onDone={async msg => { setNotice({ tone: 'ok', text: msg }); await refreshPayouts(organizationId!); }}
                    onError={text => setNotice({ tone: 'err', text })} />
                ))}
              </div>
            )}
          </Card>
        </>
      )}

      <Card className="p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Başlangıç"><DateField ariaLabel="Başlangıç" value={from} onChange={setFrom} /></Field>
          <Field label="Bitiş"><DateField ariaLabel="Bitiş" value={to} onChange={setTo} min={from || undefined} /></Field>
        </div>
      </Card>

      {loading ? <LoadingRows /> : error ? (
        <EmptyState icon="error" title="Yüklenemedi" description={error} />
      ) : !data ? null : (
        <>
          {data.totalsByCurrency.map(t => (
            <div key={t.currency} className="space-y-1">
              <p className="text-xs font-medium text-on-surface-variant">{t.currency}</p>
              <div className="grid gap-3 sm:grid-cols-3">
                <Card className="p-4"><p className="text-xs text-on-surface-variant">Bekleyen (tahmini)</p>
                  <p className="num-strong text-xl">{money(t.held, t.currency)}</p></Card>
                <Card className="p-4"><p className="text-xs text-on-surface-variant">Serbest bırakılan</p>
                  <p className="num-strong text-xl">{money(t.released, t.currency)}</p></Card>
                <Card className="p-4"><p className="text-xs text-on-surface-variant">İade edilen</p>
                  <p className="num-strong text-xl">{money(t.refunded, t.currency)}</p></Card>
              </div>
              {withholdingTotalLine(t) && (
                <p className="text-xs text-on-surface-variant" data-testid="withholding-total">
                  {withholdingTotalLine(t)!.label}: {money(withholdingTotalLine(t)!.amount, t.currency)}
                </p>
              )}
            </div>
          ))}

          {data.items.length === 0 ? (
            <EmptyState icon="payments" title="Kazanç kaydı yok" description="Seçili tarih aralığında ödenmiş sipariş yok." />
          ) : (
            <div className="space-y-3">
              {data.items.map(r => (
                <Card key={r.orderItemId} className="p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-on-surface">{VERTICAL_LABEL[r.vertical] ?? r.vertical}</p>
                      <p className="text-xs text-on-surface-variant">
                        {r.heldAt ? formatDate(r.heldAt) : ''}{r.releasedAt ? ` · Serbest: ${formatDate(r.releasedAt)}` : ''}
                      </p>
                    </div>
                    <StatusPill tone={r.escrowState === 'RELEASED' ? 'success' : r.escrowState === 'HELD' ? 'warning' : 'neutral'}>
                      {ESCROW_STATE_LABEL[r.escrowState]}
                    </StatusPill>
                  </div>
                  <div className="mt-2 grid gap-1 text-sm">
                    <div className="flex justify-between"><span className="text-outline">Brut</span><span className="num">{money(r.gross, rowCurrency(r))}</span></div>
                    <div className="flex justify-between"><span className="text-outline">Komisyon</span><span className="num">{money(r.commission, rowCurrency(r))}</span></div>
                    {withholdingLine(r) && (
                      <div className="flex justify-between" data-testid="withholding-line"><span className="text-outline">{withholdingLine(r)!.label}</span><span className="num">{money(withholdingLine(r)!.amount, rowCurrency(r))}</span></div>
                    )}
                    <div className="flex justify-between font-semibold"><span>{withholdingLine(r) ? 'Net ödeme' : 'Net'}</span><span className="num-strong">{money(r.partnerNet, rowCurrency(r))}</span></div>
                    {settlementLines(r).map(l => (
                      <div key={l.label} className="flex justify-between text-xs" data-testid="settlement-line"><span className="text-outline">{l.label}</span><span className="num">{money(l.amount, rowCurrency(r))}</span></div>
                    ))}
                  </div>
                </Card>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

interface Callbacks { orgId: string; owner: boolean; onDone: (msg: string) => Promise<void>; onError: (msg: string) => void }

function BalanceBlock({ b, orgId, owner, onDone, onError }: { b: PayoutCurrencyBalance } & Callbacks) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [idemKey, setIdemKey] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const flight = useSingleFlight();
  const [busy, setBusy] = useState(false);
  const cur = b.currency;

  function openForm() {
    setIdemKey(crypto.randomUUID());
    setAmount(formatTrAmountInput(toAmount(b.payable)));
    setFieldError(null);
    setOpen(true);
  }

  async function submit() {
    const err = validatePayoutAmount(amount, b.payable, b.minimumPayout);
    if (err) { setFieldError(err); return; }
    await flight(`payout-request:${orgId}:${cur}`, async () => {
      setBusy(true);
      try {
        await partnerApi.requestPayout(orgId, { currency: cur, amount: parseAmountInput(amount) ?? 0 }, idemKey);
        setOpen(false);
        await onDone('Ödeme talebiniz alındı.');
      } catch (e) {
        setFieldError(payoutErrorMessage(e, 'Ödeme talebi oluşturulamadı'));
        onError(payoutErrorMessage(e, 'Ödeme talebi oluşturulamadı'));
      } finally { setBusy(false); }
    });
  }

  return (
    <Card className="p-4">
      <p className="mb-2 text-xs font-medium text-on-surface-variant">{cur}</p>
      <div className="grid gap-3 sm:grid-cols-4" data-testid={`payout-balance-${cur}`}>
        <div><p className="text-xs text-on-surface-variant">Çekilebilir bakiye</p><p className="num-strong text-xl" data-testid="payout-payable">{money(b.payable, cur)}</p></div>
        <div><p className="text-xs text-on-surface-variant">Beklemede (tahmini)</p><p className="num-strong text-xl" data-testid="payout-held">{money(b.held, cur)}</p></div>
        <div><p className="text-xs text-on-surface-variant">Ödeme sürecinde</p><p className="num-strong text-xl" data-testid="payout-reserved">{money(b.reserved, cur)}</p></div>
        <div><p className="text-xs text-on-surface-variant">Ödenen toplam</p><p className="num-strong text-xl" data-testid="payout-paid-total">{money(b.paidTotal, cur)}</p></div>
      </div>
      {toAmount(b.releasedNotYetPayable) > 0 && (
        <p className="mt-2 text-xs text-on-surface-variant">Bekleme süresinde: {money(b.releasedNotYetPayable, cur)}</p>
      )}
      {toAmount(b.owed) > 0 && (
        <p className="mt-2 rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">Platforma borcunuz: {money(b.owed, cur)}. Yeni kazançlardan mahsup edilir.</p>
      )}
      <div className="mt-3">
        {b.blockedReason === 'NOT_OWNER' || !owner ? (
          b.blockedReason && b.blockedReason !== 'NOT_OWNER' ? <p className="text-sm text-on-surface-variant">{PAYOUT_BLOCKED_LABEL[b.blockedReason]}</p> : null
        ) : open ? (
          <div className="space-y-2">
            <Field label={`Tutar (${cur})`} hint={`Asgari ${money(b.minimumPayout, cur)}`} error={fieldError}>
              <input className={inputClass} inputMode="decimal" value={amount} onChange={e => { setAmount(e.target.value); setFieldError(null); }} />
            </Field>
            <div className="flex flex-wrap gap-2">
              <Button variant="ghost" type="button" onClick={() => setAmount(formatTrAmountInput(toAmount(b.payable)))}>Tümünü çek</Button>
              <Button type="button" disabled={busy} onClick={submit}>Talep gönder</Button>
              <Button variant="ghost" type="button" onClick={() => setOpen(false)}>Vazgeç</Button>
            </div>
          </div>
        ) : b.canRequest ? (
          <Button icon="payments" onClick={openForm}>Ödeme talep et</Button>
        ) : b.blockedReason ? (
          <p className="text-sm text-on-surface-variant">{PAYOUT_BLOCKED_LABEL[b.blockedReason]}</p>
        ) : null}
      </div>
    </Card>
  );
}

function PayoutRow({ p, orgId, owner, onDone, onError }: { p: PartnerPayout } & Callbacks) {
  const flight = useSingleFlight();
  const [busy, setBusy] = useState(false);
  async function cancel() {
    await flight(`payout-cancel:${p.id}`, async () => {
      setBusy(true);
      try {
        await partnerApi.cancelPayout(orgId, p.id);
        await onDone('Ödeme talebi iptal edildi.');
      } catch (e) { onError(payoutErrorMessage(e, 'Talep iptal edilemedi')); } finally { setBusy(false); }
    });
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-outline-variant/40 p-3 text-sm">
      <div>
        <p className="num-strong text-on-surface">{money(p.amount, p.currency)}</p>
        <p className="text-xs text-on-surface-variant">{formatDate(p.requestedAt)} · {p.maskedIban}</p>
        {p.status === 'PAID' && p.paidAt && <p className="text-xs text-on-surface-variant">Ödeme tarihi: {formatDate(p.paidAt)}</p>}
        {p.status === 'PAID' && p.paymentReference && <p className="text-xs text-on-surface-variant">Banka referansi: {p.paymentReference}</p>}
        {p.status === 'FAILED' && p.failureReason && <p className="text-xs text-error">Neden: {p.failureReason}</p>}
        {p.status === 'CANCELLED' && p.cancelReason && <p className="text-xs text-on-surface-variant">Neden: {p.cancelReason}</p>}
      </div>
      <div className="flex items-center gap-2">
        <StatusPill tone={PAYOUT_STATUS_TONE[p.status]}>{PAYOUT_STATUS_LABEL[p.status]}</StatusPill>
        {p.status === 'REQUESTED' && owner && <Button variant="ghost" disabled={busy} onClick={cancel}>İptal</Button>}
      </div>
    </div>
  );
}

function BankSection({ bank, orgId, owner, onDone, onError }: { bank: PartnerBankAccount | null } & Callbacks) {
  const [editing, setEditing] = useState(false);
  const [holder, setHolder] = useState('');
  const [iban, setIban] = useState('');
  const flight = useSingleFlight();
  const [busy, setBusy] = useState(false);
  const ibanError = ibanProblem(iban);
  const formOpen = editing || (!bank && owner);

  async function save() {
    if (holder.trim().length < 2 || !isValidTrIban(iban)) return;
    await flight(`bank-save:${orgId}`, async () => {
      setBusy(true);
      try {
        await partnerApi.saveBankAccount(orgId, { accountHolderName: holder.trim(), iban });
        setIban(''); setHolder(''); setEditing(false);
        await onDone('Banka hesabı kaydedildi, yönetici onayı bekleniyor.');
      } catch (e) { onError(payoutErrorMessage(e, 'Banka hesabı kaydedilemedi')); } finally { setBusy(false); }
    });
  }

  async function remove() {
    await flight(`bank-remove:${orgId}`, async () => {
      setBusy(true);
      try {
        await partnerApi.deleteBankAccount(orgId);
        await onDone('Banka hesabı kaldırıldı.');
      } catch (e) { onError(payoutErrorMessage(e, 'Banka hesabı kaldırılamadı')); } finally { setBusy(false); }
    });
  }

  return (
    <Card className="p-4">
      <h3 className="mb-3 font-semibold text-on-surface">Banka hesabı</h3>
      {bank && bank.status !== 'DISABLED' && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm" data-testid="bank-account-current">
          <div>
            <p className="num text-on-surface">{bank.maskedIban}</p>
            <p className="text-xs text-on-surface-variant">{bank.accountHolderName}</p>
            {bank.status === 'REJECTED' && bank.rejectReason && <p className="text-xs text-error">Neden: {bank.rejectReason}</p>}
          </div>
          <StatusPill tone={BANK_STATUS_TONE[bank.status]}>{BANK_STATUS_LABEL[bank.status]}</StatusPill>
        </div>
      )}
      {!bank && !owner && <p className="text-sm text-on-surface-variant">Banka hesabı tanımlı değil. Hesabı yalnızca işletme sahibi ekleyebilir.</p>}
      {owner && !formOpen && bank && (
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => setEditing(true)}>Değiştir</Button>
          <Button variant="ghost" disabled={busy} onClick={remove}>Kaldır</Button>
        </div>
      )}
      {owner && formOpen && (
        <div className="space-y-2">
          <p className="text-xs text-on-surface-variant">Hesap bilgisini değiştirmek yeniden onay gerektirir, onaylanana kadar ödeme talep edilemez. Mevcut IBAN güvenlik için gösterilmez.</p>
          <Field label="Hesap sahibi"><input className={inputClass} value={holder} onChange={e => setHolder(e.target.value)} /></Field>
          <Field label="IBAN" error={ibanError} hint="TR00 0000 0000 0000 0000 0000 00"><input className={inputClass} autoComplete="off" value={iban} onChange={e => setIban(e.target.value)} /></Field>
          <div className="flex gap-2">
            <Button data-testid="bank-account-save" disabled={busy || holder.trim().length < 2 || !isValidTrIban(iban)} onClick={save}>Kaydet</Button>
            {bank && <Button variant="ghost" onClick={() => { setEditing(false); setIban(''); }}>Vazgeç</Button>}
          </div>
        </div>
      )}
    </Card>
  );
}