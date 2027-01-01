'use client';

import { Fragment, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Button, EmptyState, Field, PageHeader, Section, StatCard, Toolbar, inputClass } from '@/components/panel';
import { ApiError, api } from '@/lib/api';
import { adminApi } from '@/lib/admin';
import { useAuth } from '@/lib/auth';
import { deletedOrgText, orgLabel } from '@/lib/org-names';
import { currentReportMonth, defaultReportMonth, isValidMonth } from '@/lib/withholding';
import {
  amountCell, bankText, byLongestWait, dayText, daysText, istanbulDateTime, monthChoices, monthEndCsvName, monthEndCsvPath, monthEndDetailPath, monthEndPath, monthName, payoutTypeText,
  partnerMismatchText, profileText, reasonText, splitPendingText, requestText, rowAddsUp, rowNotes, verticalText, salesAddUp, tl, waitingBlockers, CSV_BUTTON_TEXT, LEDGER_MISMATCH_TEXT, LEDGER_OK_TEXT, MONTH_OPEN_TEXT, NOTHING_AUTOMATIC_TEXT,
  STATEMENT_RULE_TEXT, TAX_MISSING_TEXT, WAITING_ORDER_TEXT, WAITING_PATH,
  type MonthEndDetail, type MonthEndRow, type MonthEndStatement, type WaitingCompany,
} from '@/lib/month-end';

const ORG_STATUSES = ['ACTIVE', 'SUSPENDED', 'PENDING', 'ARCHIVED'] as const;
// D136 4: 13 columns must fit 1366 px (Okan: "Ödenecek" and "Borç" were cut off): small type, tight cells, wrapping heads
const TH = 'px-1.5 py-2 text-right font-semibold align-bottom leading-tight';
const TD = 'px-1.5 py-1.5 text-right num whitespace-nowrap';

/** D136 "Ay sonu": statement per company and month, one company by item, who waits for money. Read only. */
export default function MonthEndPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const [month, setMonth] = useState(() => defaultReportMonth());
  const [data, setData] = useState<MonthEndStatement | null>(null);
  const [waiting, setWaiting] = useState<WaitingCompany[] | null>(null);
  const [detail, setDetail] = useState<MonthEndDetail | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [namesLoaded, setNamesLoaded] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isAdmin) return;
    let alive = true;
    void Promise.allSettled(ORG_STATUSES.map(s => adminApi.organizations(s))).then(rs => {
      if (!alive) return;
      const map: Record<string, string> = {};
      for (const r of rs) if (r.status === 'fulfilled') for (const o of r.value.data ?? []) map[o.id] = o.name;
      setNames(map);
      setNamesLoaded(rs.every(r => r.status === 'fulfilled'));
    });
    api.get<WaitingCompany[]>(WAITING_PATH).then(r => { if (alive) setWaiting(r.data ?? []); }).catch(() => { if (alive) setWaiting([]); });
    return () => { alive = false; };
  }, [isAdmin]);

  const load = useCallback(async (m: string) => {
    if (!isValidMonth(m)) return;
    setError('');
    setDetail(null);
    try {
      setData((await api.get<MonthEndStatement>(monthEndPath(m))).data);
    } catch (cause) {
      setData(null);
      setError(cause instanceof ApiError && cause.status === 403 ? 'Bu dökümü görme yetkiniz yok.' : 'Ay sonu dökümü yüklenemedi.');
    }
  }, []);

  useEffect(() => {
    if (!isAdmin) return;
    let alive = true;
    void Promise.resolve().then(() => { if (alive) return load(month); });
    return () => { alive = false; };
  }, [isAdmin, month, load]);

  async function download() {
    setBusy(true);
    try {
      const blob = await api.getBlob(monthEndCsvPath(month));
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = monthEndCsvName(month);
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setError('Excel dökümü indirilemedi.');
    } finally {
      setBusy(false);
    }
  }

  async function open(r: MonthEndRow) {
    try {
      setDetail((await api.get<MonthEndDetail>(monthEndDetailPath(month, r.organizationId))).data);
    } catch {
      setError('Firma dökümü yüklenemedi.');
    }
  }

  const name = (id: string, title: string | null) => names[id] ?? title ?? (namesLoaded ? deletedOrgText(id) : orgLabel(names, id));

  if (!isAdmin) {
    return <div className="py-12 text-center"><p className="text-sm text-on-surface-variant">Bu sayfa yalnızca yöneticiler içindir</p></div>;
  }

  return (
    <div className="space-y-space-md">
      <PageHeader title="Ay sonu" subtitle="Firma bazında hakediş, ödeme ve borç dökümü" />
      <p className="text-xs text-on-surface-variant">Satış yalnız firmanın kendi satışıdır: satış − komisyon − stopaj = serbest kalan. İptal edilenler ve havayoluna ödenen biletler satırın altında ayrıca yazar.</p>
      <Toolbar>
        <Field label="Ay">
          {/* D136 4: the browser's month field spoke the browser's language ("December 2026") */}
          <select value={month} onChange={e => setMonth(e.target.value)} className={inputClass} data-testid="month-select">
            {monthChoices(currentReportMonth()).map(m => <option key={m} value={m}>{monthName(m)}</option>)}
          </select>
        </Field>
        <Button type="button" variant="secondary" onClick={() => setMonth(currentReportMonth())}>Bu ay</Button>
        <Button type="button" icon="download" onClick={() => void download()} disabled={busy || !data || data.rows.length === 0}>{busy ? 'İndiriliyor...' : CSV_BUTTON_TEXT}</Button>
        <Button type="button" variant="secondary" onClick={() => window.print()} disabled={!data}>Yazdır</Button>
      </Toolbar>
      {error && <p role="alert" className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{error}</p>}

      {data && (
        <>
          {data.monthOpen && <p role="status" className="rounded-lg bg-warning-container px-3 py-2 text-sm text-on-warning-container" data-testid="month-open">{MONTH_OPEN_TEXT}</p>}
          <div className="grid gap-3 sm:grid-cols-3">
            {data.totals.map(t => (
              <Fragment key={t.currency}>
                <StatCard label={`Açılış (${t.currency})`} value={tl(t.opening, t.currency)} />
                <StatCard label={`Serbest kalan hakediş (${t.currency})`} value={tl(t.released, t.currency)} />
                <StatCard label={`Kapanış (${t.currency})`} value={<span data-testid="total-closing">{tl(t.closing, t.currency)}</span>}
                  hint={t.matchesLedger ? LEDGER_OK_TEXT : LEDGER_MISMATCH_TEXT} />
              </Fragment>
            ))}
          </div>
          <p className="text-xs text-on-surface-variant">{STATEMENT_RULE_TEXT}</p>
          {data.totals.map(t => splitPendingText(t) && <p key={`sp-${t.currency}`} className="text-xs text-on-surface" data-testid="split-pending">{splitPendingText(t)}</p>)}
          {data.rows.length === 0 ? <EmptyState icon="receipt_long" title="Bu ay hareket yok" /> : (
            <div className="overflow-x-auto rounded-xl border border-outline-variant bg-surface-container-lowest">
              <table className="w-full text-xs" data-testid="month-end-table">
                <caption className="px-2 py-1 text-left text-xs text-on-surface-variant">{`Ay sonu dökümü ${monthName(data.month)} · tutarlar TL`}</caption>
                <thead className="bg-surface-container-low">
                  <tr>
                    <th scope="col" className="px-1.5 py-2 text-left font-semibold align-bottom">Firma</th>
                    {['Açılış', 'Satış', 'Komisyon', 'Stopaj', 'Serbest kalan', 'Düşülen', 'Düzeltme', 'Ödemeye ayrılan', 'Ödenen', 'Kapanış', 'Ödenecek', 'Borç']
                      .map(h => <th key={h} scope="col" className={TH}>{h}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map(r => (
                    <tr key={`${r.organizationId}-${r.currency}`} className={`border-t border-outline-variant ${r.taxIdMissing || r.balanced === false ? 'bg-error-container/40' : ''}`}
                      data-testid={r.taxIdMissing ? 'month-end-row-missing' : 'month-end-row'}>
                      <th scope="row" className="px-1.5 py-1.5 text-left font-medium min-w-40 max-w-56">
                        <button type="button" onClick={() => void open(r)} className="min-h-11 text-left text-primary underline">{name(r.organizationId, r.legalTitle)}</button>
                        {r.taxIdMissing && <p className="text-xs font-normal text-error">{TAX_MISSING_TEXT} <Link href="/admin/payouts" className="underline">Ödeme bilgilerine git</Link></p>}
                        {partnerMismatchText(r) && <p className="text-xs font-normal text-error" data-testid="month-end-partner-mismatch">{partnerMismatchText(r)}</p>}
                        {!rowAddsUp(r) && <p className="text-xs font-normal text-error">Satır toplamı tutmuyor</p>}
                        {(!r.salesAddUp || !salesAddUp(r)) && <p className="text-xs font-normal text-error" data-testid="month-end-sales-mismatch">Satış − komisyon − stopaj, serbest kalanı tutmuyor: firma dökümünü açın.</p>}
                        {rowNotes(r).map(n => <p key={n} className="text-xs font-normal text-on-surface-variant" data-testid="month-end-row-note">{n}</p>)}
                      </th>
                      {[r.opening, r.sales, r.commission, r.withholding, r.released, r.ledgerDebits, r.adjustments, r.reservedForPayout, r.paidOut, r.closing, r.toPay, r.debt]
                        .map((v, i) => <td key={i} className={TD}>{r.currency === 'TRY' ? amountCell(v) : tl(v, r.currency)}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {detail && (
        <Section title={`${name(detail.organizationId, data?.rows.find(r => r.organizationId === detail.organizationId)?.legalTitle ?? null)} · ${detail.month}`}>
          <div className="space-y-3 text-sm" data-testid="month-end-detail">
            {detail.items.length === 0 ? <p className="text-on-surface-variant">Bu ay serbest kalan kalem yok.</p> : (
              <ul className="space-y-1">
                {detail.items.map(i => (
                  <li key={i.orderItemId} className="num">
                    {istanbulDateTime(i.releasedAt)} · #{i.orderId.slice(0, 8)} · {verticalText(i.vertical)}{reasonText(i.settlementReason) ? ` · ${reasonText(i.settlementReason)}` : ''} · satış {tl(i.sales, i.currency)} − komisyon {tl(i.commission, i.currency)} − stopaj {tl(i.withholding, i.currency)} = hakediş {tl(i.net, i.currency)}
                  </li>
                ))}
              </ul>
            )}
            {detail.payoutLedger.length > 0 && (
              <ul className="space-y-1">
                {detail.payoutLedger.map((l, k) => <li key={k} className="num">{istanbulDateTime(l.at)} · {payoutTypeText(l.type)} · {tl(l.delta, l.currency)}{l.reference ? ` · ${l.reference}` : ''}</li>)}
              </ul>
            )}
          </div>
        </Section>
      )}

      <Section title="Para bekleyen firmalar" description={`${NOTHING_AUTOMATIC_TEXT} ${WAITING_ORDER_TEXT}`}>
        {waiting === null ? <p className="text-sm text-on-surface-variant">Yükleniyor...</p> : waiting.length === 0
          ? <p className="text-sm text-on-surface-variant">Serbest kalmış ve ödenmemiş hakedişi olan firma yok.</p> : (
            <ul className="space-y-2" data-testid="waiting-list">
              {byLongestWait(waiting).map(w => (
                <li key={`${w.organizationId}-${w.currency}`} className={`rounded-lg p-3 text-sm ${w.late ? 'bg-error-container/40' : 'bg-surface-container-low'}`}>
                  <p className="font-semibold">{name(w.organizationId, w.legalTitle)}: <span className="num">{tl(w.releasedOpen, w.currency)}</span></p>
                  <p className="text-on-surface-variant">
                    {w.since ? `${dayText(w.since)} tarihinden beri · ${daysText(w)}` : daysText(w)} · Banka: {bankText(w.bankAccountStatus)} · Ödeme bilgileri: {profileText(w.payoutProfileStatus)} · {requestText(w.openRequestStatus)}
                  </p>
                  {waitingBlockers(w).length > 0 && <p className="text-xs text-on-surface-variant">Eksik: {waitingBlockers(w).join(', ')}</p>}
                </li>
              ))}
            </ul>
          )}
      </Section>
    </div>
  );
}
