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
import { canViewCompanyMoney, canViewFinance, COMPANY_MONEY_FORBIDDEN_TEXT, FINANCE_FORBIDDEN_TEXT } from '@/lib/partner-permissions';
import { formatDate } from '@/lib/utils';
import { useSingleFlight } from '@/lib/use-single-flight';
import { Button, DataTable, EmptyState, Field, inputClass, LoadingRows, PageHeader, Section, StatCard, StatusChip, Toolbar } from '@/components/partner/ui';
import { PayoutProfileSection } from '@/components/partner/PayoutProfileSection';
import { HotelMoneyNote } from '@/components/partner/HotelMoneyNote';
import Link from 'next/link';
import { STOPAJ_VS_KONAKLAMA, earningOrderText, earningWhenText } from '@/lib/earnings-when';
import { BUSINESS_VERTICAL, MONEY_ARRIVAL_NOTE, REFUNDED_COMMISSION_TEXT, REFUNDED_ROW_NOTE, REFUNDED_TOTAL_LABEL, REFUNDED_TOTAL_NOTE, commissionNote, commissionRateApi, percentText, settlementLines, type EffectiveCommissionRate } from '@/lib/payout-profile';
import { WITHHOLDING_EXPLAIN, withholdingLine, withholdingTotalLine } from '@/lib/withholding';
import { deductionsLine, earningsCsv, earningsCsvName, netFormula } from '@/lib/earnings-csv';
import { BANK_REVIEW_NOTE } from '@/lib/waiting-on-you';
import { carEarningLabel } from '@/lib/car-return';
import { todayInIstanbul } from '@/lib/istanbul-time';

/** today minus 89 days: with today the 90 days the server shows without a range. */
function defaultEarningsFrom(today: string): string {
  const [y, m, d] = today.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d - 89)).toISOString().slice(0, 10);
}

/** Download of the rows shown (the chosen period) for the accountant. */
function downloadEarningsCsv(items: PartnerEarnings['items'], currency: string | null, from: string, to: string) {
  const csv = earningsCsv(items, currency, r => ({
    vertical: VERTICAL_LABEL[r.vertical] ?? r.vertical,
    state: carEarningLabel(r.vertical, r.escrowState as PartnerEarnings['items'][number]['escrowState']) ?? ESCROW_STATE_LABEL[r.escrowState as PartnerEarnings['items'][number]['escrowState']] ?? r.escrowState,
  }));
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = earningsCsvName(from, to);
  a.click();
  URL.revokeObjectURL(url);
}

const VERTICAL_LABEL: Record<string, string> = { HOTEL: 'Otel', CAR: 'Araç', FLIGHT: 'Uçuş', BUS: 'Otobüs', TOUR: 'Tur' };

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
  if (!canViewCompanyMoney(membership)) {
    // D148: hotel manager / hotel owner; his hotels are in "Otel otel" on Raporlar (D150)
    return <EmptyState icon="lock" title="Erişim yok" description={`${COMPANY_MONEY_FORBIDDEN_TEXT} Otellerinizin satış, komisyon ve net tutarlarını Raporlar sayfasındaki "Otel otel" tablosunda görürsünüz.`}
      action={<Link href="/partner/reports" className="inline-flex min-h-11 items-center rounded-full bg-primary px-4 text-sm font-semibold text-on-primary">Raporlara git</Link>} />;
  }
  return <PartnerEarningsPage />;
}

function PartnerEarningsPage() {
  const { organizationId, membership, businessType, hotels, loading: workspaceLoading } = usePartner();
  const isOwner = !!membership?.roles.some(r => r.role === 'ORGANIZATION_OWNER');
  // hog 01.01.2027: the last 90 days by default (the server answers at most one year per request)
  const [from, setFrom] = useState(() => defaultEarningsFrom(todayInIstanbul()));
  const [to, setTo] = useState(() => todayInIstanbul());
  // D150: the owner of a chain narrows the rows to one hotel (the server filters, the totals follow)
  const [hotelFilter, setHotelFilter] = useState('');
  const showHotelFilter = isOwner && businessType === 'HOTEL' && hotels.length > 1;
  const hotelId = showHotelFilter ? hotelFilter : '';
  const key = `${organizationId}|${from}|${to}|${hotelId}`;
  const [result, setResult] = useState<{ key: string; data: PartnerEarnings | null; error: string | null } | null>(null);
  const [payout, setPayout] = useState<{ org: string; state: PayoutState } | null>(null);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [rates, setRates] = useState<{ org: string; list: EffectiveCommissionRate[] } | null>(null);

  useEffect(() => {
    if (!organizationId) return;
    const vertical = businessType ? BUSINESS_VERTICAL[businessType] : undefined;
    let alive = true;
    // no rate or no answer: the commission line is simply not shown (PERSONA-FIXES-CONTRACT 1.3)
    commissionRateApi.current(organizationId, vertical ? [vertical] : [])
      .then(res => { if (alive) setRates({ org: organizationId, list: res.data ?? [] }); })
      .catch(() => { if (alive) setRates({ org: organizationId, list: [] }); });
    return () => { alive = false; };
  }, [organizationId, businessType]);
  const rateNote = rates && rates.org === organizationId ? commissionNote(rates.list, businessType ? BUSINESS_VERTICAL[businessType] : undefined) : null;
  useEffect(() => {
    if (!organizationId) return;
    let alive = true;
    partnerApi.earnings(organizationId, { from, to, hotelId: hotelId || undefined })
      .then(res => { if (alive) setResult({ key, data: res.data, error: null }); })
      .catch(e => { if (alive) setResult({ key, data: null, error: partnerErrorMessage(e, 'Kazançlar yüklenemedi') }); });
    return () => { alive = false; };
  }, [organizationId, from, to, hotelId, key]);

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
  const payoutCallbacks = {
    onDone: async (msg: string) => { setNotice({ tone: 'ok', text: msg }); await refreshPayouts(organizationId!); },
    onError: (text: string) => setNotice({ tone: 'err', text }),
  };

  return (
    <div className="space-y-space-lg">
      <PageHeader title="Kazançlar" subtitle="Komisyon sonrası net kazancınız"
        actions={data && data.items.length > 0 ? (
          <Button variant="secondary" icon="download" className="min-h-11" onClick={() => downloadEarningsCsv(data.items, rowCurrency({}), from, to)}>
            Muhasebe için CSV indir
          </Button>
        ) : undefined} />

      {notice && (
        <p role={notice.tone === 'ok' ? 'status' : 'alert'}
          className={`rounded-lg px-3 py-2 text-sm ${notice.tone === 'ok' ? 'bg-success-container text-on-success-container' : 'bg-error-container text-on-error-container'}`}>{notice.text}</p>
      )}

      {!ps ? <LoadingRows /> : (
        <>
          {ps.error && <EmptyState icon="error" title="Ödeme bilgileri yüklenemedi" description={ps.error} />}
          {rateNote && <p className="text-sm text-on-surface" data-testid="commission-rate-note">{rateNote}</p>}
          {ps.balance && ps.balance.balances.length > 0 && (
            <div className="space-y-3">
              {ps.balance.balances.map(b => (
                <BalanceBlock key={b.currency} b={b} orgId={organizationId!} owner={isOwner} {...payoutCallbacks} />
              ))}
              {ps.balance.holdbackDays > 0 && (
                <p className="text-xs text-on-surface-variant">Serbest bırakılan tutarlar {ps.balance.holdbackDays} gün sonra çekilebilir olur.</p>
              )}
            </div>
          )}
          {businessType === 'HOTEL' ? <HotelMoneyNote /> : <p className="text-xs text-on-surface-variant" data-testid="money-arrival-note">{MONEY_ARRIVAL_NOTE}</p>}

          <PayoutProfileSection key={organizationId} orgId={organizationId!} owner={isOwner} />

          <BankSection bank={ps.bank} orgId={organizationId!} owner={isOwner} {...payoutCallbacks} />

          <section className="space-y-2" aria-labelledby="payout-history-title">
            <h2 id="payout-history-title" className="text-base font-semibold text-on-surface">Ödeme geçmişi</h2>
            <DataTable<PartnerPayout>
              caption="Ödeme geçmişi"
              rows={ps.payouts}
              rowKey={p => p.id}
              empty={<EmptyState bare icon="receipt_long" title="Henüz ödeme talebi yok." />}
              columns={[
                {
                  key: 'amount', header: 'Tutar', primary: true,
                  cell: p => (
                    <div className="min-w-0">
                      <p className="num-strong text-on-surface">{money(p.amount, p.currency)}</p>
                      <p className="text-xs font-normal text-on-surface-variant">{p.maskedIban}</p>
                      {p.status === 'PAID' && p.paymentReference && <p className="text-xs font-normal text-on-surface-variant">Banka referansı: {p.paymentReference}</p>}
                      {p.status === 'FAILED' && p.failureReason && <p className="text-xs font-normal text-error">Neden: {p.failureReason}</p>}
                      {p.status === 'CANCELLED' && p.cancelReason && <p className="text-xs font-normal text-on-surface-variant">Neden: {p.cancelReason}</p>}
                    </div>
                  ),
                },
                { key: 'requested', header: 'Talep tarihi', cell: p => <span className="num text-sm">{formatDate(p.requestedAt)}</span> },
                { key: 'paid', header: 'Ödeme tarihi', cell: p => p.status === 'PAID' && p.paidAt ? <span className="num text-sm">{formatDate(p.paidAt)}</span> : '-' },
                { key: 'status', header: 'Durum', cell: p => <StatusChip tone={PAYOUT_STATUS_TONE[p.status]}>{PAYOUT_STATUS_LABEL[p.status]}</StatusChip> },
              ]}
              actions={p => p.status === 'REQUESTED' && isOwner
                ? <PayoutCancelButton p={p} orgId={organizationId!} owner={isOwner} {...payoutCallbacks} />
                : null}
            />
          </section>
        </>
      )}

      <section className="space-y-3" aria-labelledby="earnings-items-title">
      <h2 id="earnings-items-title" className="text-base font-semibold text-on-surface">Kazanç kayıtları</h2>
      <Toolbar>
        <Field label="Başlangıç"><DateField kind="filter" ariaLabel="Başlangıç" value={from} onChange={setFrom} /></Field>
        <Field label="Bitiş"><DateField kind="filter" ariaLabel="Bitiş" value={to} onChange={setTo} min={from || undefined} /></Field>
        {showHotelFilter && (
          <Field label="Otel">
            <select className={`${inputClass} min-h-11`} aria-label="Otel" value={hotelFilter} onChange={e => setHotelFilter(e.target.value)} data-testid="earnings-hotel-filter">
              <option value="">Tüm oteller</option>
              {hotels.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
            </select>
          </Field>
        )}
      </Toolbar>

      {loading ? <LoadingRows /> : error ? (
        <EmptyState icon="error" title="Yüklenemedi" description={error} />
      ) : !data ? null : (
        <>
          {data.totalsByCurrency.map(t => (
            <div key={t.currency} className="space-y-2">
              <p className="text-xs font-medium text-on-surface-variant">{t.currency}</p>
              <div className="grid gap-3 sm:grid-cols-3">
                <StatCard label="Bekleyen (tahmini)" value={money(t.held, t.currency)} />
                <StatCard label="Serbest bırakılan" value={money(t.released, t.currency)} />
                <StatCard label={REFUNDED_TOTAL_LABEL} value={money(t.refunded, t.currency)} />
              </div>
              {deductionsLine(data.items.filter(r => (rowCurrency(r) ?? t.currency) === t.currency), n => money(n, t.currency)) && (
                <p className="text-sm text-on-surface" data-testid="deductions-line">
                  {deductionsLine(data.items.filter(r => (rowCurrency(r) ?? t.currency) === t.currency), n => money(n, t.currency))}
                </p>
              )}
              {Number(t.refunded) > 0 && <p className="text-xs text-on-surface-variant" data-testid="refunded-total-note">{REFUNDED_TOTAL_NOTE}</p>}
              {withholdingTotalLine(t) && (
                <p className="text-xs text-on-surface-variant" data-testid="withholding-total">
                  {withholdingTotalLine(t)!.label}: {money(withholdingTotalLine(t)!.amount, t.currency)}. {WITHHOLDING_EXPLAIN} {STOPAJ_VS_KONAKLAMA}
                </p>
              )}
            </div>
          ))}

          {data.items.length === 0 ? (
            <EmptyState icon="payments" title="Kazanç kaydı yok" description="Seçili tarih aralığında ödenmiş sipariş yok." />
          ) : (
            <DataTable<PartnerEarnings['items'][number]>
              caption="Kazanç kayıtları"
              rows={data.items}
              rowKey={r => r.orderItemId}
              columns={[
                {
                  key: 'item', header: 'Kalem', primary: true,
                  cell: r => (
                    <div className="min-w-0">
                      <p className="font-semibold text-on-surface">{VERTICAL_LABEL[r.vertical] ?? r.vertical}{r.hotelName ? ` · ${r.hotelName}` : ''}</p>
                      <p className="num text-xs font-normal text-on-surface-variant">
                        {r.heldAt ? formatDate(r.heldAt) : ''}{r.releasedAt ? ` · Serbest: ${formatDate(r.releasedAt)}` : ''}
                      </p>
                      {earningOrderText(r) && (
                        <Link href="/partner/orders" className="num text-xs font-medium text-primary underline">{earningOrderText(r)}</Link>
                      )}
                      {earningWhenText(r) && <p className="text-xs font-normal text-on-surface-variant" data-testid="earning-when">{earningWhenText(r)}</p>}
                    </div>
                  ),
                },
                {
                  key: 'status', header: 'Durum',
                  cell: r => (
                    <StatusChip tone={r.escrowState === 'RELEASED' ? 'success' : r.escrowState === 'HELD' ? 'warning' : 'neutral'}>
                      {carEarningLabel(r.vertical, r.escrowState) ?? ESCROW_STATE_LABEL[r.escrowState]}
                    </StatusChip>
                  ),
                },
                { key: 'gross', header: 'Brüt', numeric: true, cell: r => <span className="num">{money(r.gross, rowCurrency(r))}</span> },
                {
                  key: 'commission', header: 'Komisyon', numeric: true,
                  cell: r => r.escrowState === 'REFUNDED'
                    ? <span>{REFUNDED_COMMISSION_TEXT}</span>
                    : <span className="num">{money(r.commission, rowCurrency(r))}{percentText(r.commissionRate) ? ` (${percentText(r.commissionRate)})` : ''}</span>,
                },
                {
                  key: 'net', header: 'Net', numeric: true,
                  cell: r => r.escrowState === 'REFUNDED' ? (
                    <span className="block space-y-0.5">
                      <span className="block font-semibold">Net: <span className="num-strong">{money(0, rowCurrency(r))}</span></span>
                      <span className="block text-xs text-on-surface-variant" data-testid="refunded-line">{REFUNDED_ROW_NOTE}</span>
                    </span>
                  ) : (
                    <span className="block space-y-0.5">
                      {withholdingLine(r) && (
                        <span className="block text-xs text-on-surface-variant" data-testid="withholding-line">{withholdingLine(r)!.label}: <span className="num">{money(withholdingLine(r)!.amount, rowCurrency(r))}</span></span>
                      )}
                      <span className="block font-semibold">{withholdingLine(r) ? 'Net ödeme' : 'Net'}: <span className="num-strong">{money(r.partnerNet, rowCurrency(r))}</span></span>
                      {settlementLines(r).map(l => (
                        <span key={l.label} className="block text-xs text-on-surface-variant" data-testid="settlement-line">{l.label}: <span className="num">{money(l.amount, rowCurrency(r))}</span></span>
                      ))}
                      <span className="block text-xs text-on-surface-variant num" data-testid="net-formula">{netFormula(r, n => money(n, rowCurrency(r)))}</span>
                    </span>
                  ),
                },
              ]}
            />
          )}
        </>
      )}
      </section>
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
    <Section title={`Bakiye (${cur})`} bodyClassName="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid={`payout-balance-${cur}`}>
        <StatCard label="Çekilebilir bakiye" value={<span data-testid="payout-payable">{money(b.payable, cur)}</span>} />
        <StatCard label="Beklemede (tahmini)" value={<span data-testid="payout-held">{money(b.held, cur)}</span>} />
        <StatCard label="Ödeme sürecinde" value={<span data-testid="payout-reserved">{money(b.reserved, cur)}</span>} />
        <StatCard label="Ödenen toplam" value={<span data-testid="payout-paid-total">{money(b.paidTotal, cur)}</span>} />
      </div>
      {toAmount(b.releasedNotYetPayable) > 0 && (
        <p className="text-xs text-on-surface-variant">Bekleme süresinde: {money(b.releasedNotYetPayable, cur)}</p>
      )}
      {toAmount(b.owed) > 0 && (
        <p className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">Platforma borcunuz: {money(b.owed, cur)}. Yeni kazançlardan mahsup edilir.</p>
      )}
      <div className="border-t border-outline-variant pt-3">
        {b.blockedReason === 'NOT_OWNER' || !owner ? (
          b.blockedReason && b.blockedReason !== 'NOT_OWNER' ? <p className="text-sm text-on-surface-variant">{PAYOUT_BLOCKED_LABEL[b.blockedReason]}</p> : null
        ) : open ? (
          <div className="space-y-2">
            <Field label={`Tutar (${cur})`} hint={`Asgari ${money(b.minimumPayout, cur)}`} error={fieldError}>
              <input className={inputClass} inputMode="decimal" value={amount} onChange={e => { setAmount(e.target.value); setFieldError(null); }} />
            </Field>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" type="button" onClick={() => setAmount(formatTrAmountInput(toAmount(b.payable)))}>Tümünü çek</Button>
              <Button variant="ghost" type="button" onClick={() => setOpen(false)}>Vazgeç</Button>
              <Button type="button" disabled={busy} onClick={submit}>Talep gönder</Button>
            </div>
          </div>
        ) : b.canRequest ? (
          <Button icon="payments" onClick={openForm}>Ödeme talep et</Button>
        ) : b.blockedReason ? (
          <p className="text-sm text-on-surface-variant">{PAYOUT_BLOCKED_LABEL[b.blockedReason]}</p>
        ) : null}
      </div>
    </Section>
  );
}

function PayoutCancelButton({ p, orgId, onDone, onError }: { p: PartnerPayout } & Callbacks) {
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
  return <Button variant="ghost" disabled={busy} onClick={cancel}>İptal</Button>;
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
    <Section title="Banka hesabı">
      {bank && bank.status !== 'DISABLED' && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm" data-testid="bank-account-current">
          <div>
            <p className="num text-on-surface">{bank.maskedIban}</p>
            <p className="text-xs text-on-surface-variant">{bank.accountHolderName}</p>
            {bank.status === 'REJECTED' && bank.rejectReason && <p className="text-xs text-error">Neden: {bank.rejectReason}</p>}
            {bank.status === 'PENDING_VERIFICATION' && <p className="text-xs text-on-surface-variant" data-testid="bank-review-note">{BANK_REVIEW_NOTE}</p>}
          </div>
          <StatusChip tone={BANK_STATUS_TONE[bank.status]}>{BANK_STATUS_LABEL[bank.status]}</StatusChip>
        </div>
      )}
      {!bank && !owner && <p className="text-sm text-on-surface-variant">Banka hesabı tanımlı değil. Hesabı yalnızca işletme sahibi ekleyebilir.</p>}
      {owner && !formOpen && bank && (
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setEditing(true)}>Değiştir</Button>
          <Button variant="ghost" disabled={busy} onClick={remove}>Kaldır</Button>
        </div>
      )}
      {owner && formOpen && (
        <div className="space-y-3">
          <p className="text-xs text-on-surface-variant">Hesap bilgisini değiştirmek yeniden onay gerektirir, onaylanana kadar ödeme talep edilemez. Mevcut IBAN güvenlik için gösterilmez.</p>
          <Field label="Hesap sahibi"><input className={inputClass} value={holder} onChange={e => setHolder(e.target.value)} /></Field>
          <Field label="IBAN" error={ibanError} hint="TR00 0000 0000 0000 0000 0000 00"><input className={inputClass} autoComplete="off" value={iban} onChange={e => setIban(e.target.value)} /></Field>
          <div className="flex flex-wrap justify-end gap-2 border-t border-outline-variant pt-3">
            {bank && <Button variant="ghost" onClick={() => { setEditing(false); setIban(''); }}>Vazgeç</Button>}
            <Button data-testid="bank-account-save" disabled={busy || holder.trim().length < 2 || !isValidTrIban(iban)} onClick={save}>Kaydet</Button>
          </div>
        </div>
      )}
    </Section>
  );
}
