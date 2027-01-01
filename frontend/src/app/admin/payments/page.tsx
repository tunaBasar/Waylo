'use client';

import { useEffect, useRef, useState } from 'react';
import { Button, DataTable, EmptyState, Field, LoadingRows, PageHeader, Section, StatusChip, Toolbar, inputClass } from '@/components/panel';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { VERTICAL_TR, defaultRateRows, ratePercentText, verticalsWithoutDefault } from '@/lib/commission';
import { intentStatusText, noteAuthorIds, reconciliationExplain, reconciliationLabel, reconciliationPath, reconciliationTone, shortId, type ReconciliationNote } from '@/lib/reconciliation';
import { ReconciliationNoteBox } from '@/components/admin/ReconciliationNoteBox';
import { orderStatusText } from '@/lib/order-status';
import { ReconciliationQueueSection } from '@/components/admin/ReconciliationQueueSection';
import { adminApi } from '@/lib/admin';
import { orgLabelLoaded } from '@/lib/org-names';
import { istanbulDateTime } from '@/lib/month-end';
import Link from 'next/link';
import { formatMoney } from '@/lib/partner-car';
import {
  ESCROW_LABEL, SETTLEMENT_LABEL, MONEY_FORMULA_TEXT, accountLabel, balanceText, heldReason, itemTaxLine, ledgerDescription, orderMoneyPath, orderParam, payerLabel, shareStatusText, splitStatusText, totalLines, type AdminSplit, type OrderMoney,
  type OrderMoneyLedgerEntry,
} from '@/lib/order-money';

interface CommissionRate {
  id: string;
  vertical: 'HOTEL' | 'CAR' | 'FLIGHT' | 'BUS' | 'TOUR';
  supplierOrganizationId: string | null;
  rate: number;
  validFrom: string;
  createdBy: string | null;
  createdAt: string;
}

const VERTICAL_LABELS: Record<string, string> = {
  HOTEL: 'Otel',
  CAR: 'Araçlar',
  FLIGHT: 'Uçuşlar',
  BUS: 'Otobüs',
  TOUR: 'Turlar',
};

/** Amount with its currency; the server already did the math. */
function money(v: number | string | null | undefined, currency: string | null | undefined): string {
  const n = Number(v ?? 0);
  return currency ? formatMoney(n, currency) : n.toFixed(2);
}

function AdminOnly() {
  return (
    <div className="text-center py-12">
      <span aria-hidden="true" className="material-symbols-outlined text-outline text-5xl mb-3 block">lock</span>
      <p className="text-on-surface-variant text-sm">Bu sayfa yalnızca yöneticiler içindir</p>
    </div>
  );
}

interface ReconciliationItem {
  id: string;
  paymentIntentId: string;
  orderId: string;
  providerPaymentId: string | null;
  intentStatus: string;
  orderStatus: string;
  status: string;
  detail: string | null;
  createdAt: string;
  /** D136 4 */
  notes?: ReconciliationNote[];
  closed?: boolean;
}

interface ReconciliationPage {
  items: ReconciliationItem[];
  page: number;
  size: number;
  total: number;
}

const RECON_PAGE_SIZE = 20;
const RECON_FILTERS: { value: string; label: string }[] = [
  { value: '', label: 'Tümü' },
  { value: 'ESCROW_REPAIRED', label: 'Emanet onarıldı' },
  { value: 'PROVIDER_CANCELLED', label: 'Ödeme iptal edildi' },
  { value: 'MANUAL_REVIEW', label: 'Manuel inceleme' },
];

function ReconciliationSection({ onNoteSaved }: { onNoteSaved: () => void }) {
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(0);
  const [data, setData] = useState<ReconciliationPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [authors, setAuthors] = useState<Record<string, string>>({});

  useEffect(() => {
    let cancelled = false;
    api.get<ReconciliationPage>(reconciliationPath(status, page, RECON_PAGE_SIZE))
      .then(r => {
        if (cancelled) return;
        setData(r.data);
        // D136 5: the employee's name instead of the e-mail (best effort, the e-mail stays when the lookup fails)
        const ids = noteAuthorIds((r.data?.items ?? []).flatMap(it => it.notes ?? []));
        if (ids.length) void adminApi.usersByIds(ids).then(u => { if (!cancelled) setAuthors(Object.fromEntries((u.data ?? []).map(x => [x.id, x.fullName || x.email]))); }).catch(() => {});
      })
      .catch(() => { if (!cancelled) { setData(null); setError('Mutabakat kayıtları yüklenemedi'); } })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [status, page, reload]);

  const items = data?.items ?? [];
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.size)) : 1;

  return (
    <Section id="reconciliation" title="Mutabakat" bodyClassName="space-y-3"
      description="İş her dakika çalışır ve 5 dakikadan eski, emanet kaydı olmayan ödemeleri ele alır.">
      <Toolbar>
        <Field label="Durum">
          <select
            aria-label="Mutabakat durumu"
            value={status}
            onChange={e => { setLoading(true); setError(''); setStatus(e.target.value); setPage(0); }}
            className={inputClass}
          >
            {RECON_FILTERS.map(f => <option key={f.value} value={f.value}>{f.label}</option>)}
          </select>
        </Field>
      </Toolbar>

      {error && (
        <p role="alert" className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{error}</p>
      )}

      {loading ? <LoadingRows /> : !error && (
        <DataTable<ReconciliationItem>
          caption="Mutabakat kayıtları"
          rows={items}
          rowKey={it => it.id}
          empty={<EmptyState bare icon="fact_check" title="Kayıt yok" />}
          columns={[
            { key: 'time', header: 'Zaman', cell: it => <span className="text-xs text-on-surface-variant">{new Date(it.createdAt).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' })}</span> },
            { key: 'order', header: 'Sipariş', primary: true, cell: it => <span className="num select-all text-xs" title={it.orderId}>{shortId(it.orderId)}</span> },
            { key: 'flow', header: 'Ödeme → Sipariş', cell: it => <span className="text-xs">{[intentStatusText(it.intentStatus), orderStatusText(it.orderStatus)].filter(Boolean).join(' → ')}</span> },
            {
              key: 'decision', header: 'Karar',
              cell: it => <StatusChip tone={it.status === 'MANUAL_REVIEW' ? 'error' : reconciliationTone(it.status)}>{reconciliationLabel(it.status)}</StatusChip>,
            },
            {
              key: 'detail', header: 'Detay',
              cell: it => (
                <span className="block max-w-sm text-xs text-on-surface-variant">
                  {/* D136 4: what happened and what to do, in Turkish; the job's own words stay small for support */}
                  <span className="block text-on-surface">{reconciliationExplain(it.status, it.detail).what}</span>
                  <span className={`mt-1 block ${it.status === 'MANUAL_REVIEW' && !it.closed ? 'font-semibold text-error' : ''}`}>Yapılacak: {reconciliationExplain(it.status, it.detail).todo}</span>
                  {/* D136 5 (Okan): the job's English text was the largest on the row; it is for support, folded away */}
                  {it.detail && (
                    <details className="mt-1 text-xs">
                      <summary className="cursor-pointer text-on-surface-variant">Teknik ayrıntı</summary>
                      <span className="block opacity-70" lang="en">{it.detail}</span>
                    </details>
                  )}
                  <ReconciliationNoteBox id={it.id} notes={it.notes ?? []} closed={!!it.closed} names={authors} onSaved={() => { setReload(n => n + 1); onNoteSaved(); }} />
                </span>
              ),
            },
          ]}
        />
      )}

      {data && data.total > data.size && (
        <div className="flex items-center justify-between">
          <Button variant="secondary" disabled={page === 0} onClick={() => { setLoading(true); setPage(p => p - 1); }}>Önceki</Button>
          <span className="text-xs text-on-surface-variant tabular-nums">{page + 1} / {totalPages}</span>
          <Button variant="secondary" disabled={page + 1 >= totalPages} onClick={() => { setLoading(true); setPage(p => p + 1); }}>Sonraki</Button>
        </div>
      )}
    </Section>
  );
}

export default function PaymentsPage() {
  const [queueReload, setQueueReload] = useState(0);
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const [rates, setRates] = useState<CommissionRate[]>([]);
  const [rateLoading, setRateLoading] = useState(true);
  const [rateError, setRateError] = useState('');

  // Form state
  const [formVertical, setFormVertical] = useState('HOTEL');
  const [formOrgId, setFormOrgId] = useState('');
  const [formRate, setFormRate] = useState('');
  const [formValidFrom, setFormValidFrom] = useState('');
  const [formError, setFormError] = useState('');
  const [formSuccess, setFormSuccess] = useState('');
  const [formSaving, setFormSaving] = useState(false);
  const savingRef = useRef(false);

  // Ledger state
  const [ledgerOrderId, setLedgerOrderId] = useState('');
  const [ledgerData, setLedgerData] = useState<OrderMoney | null>(null);
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [ledgerError, setLedgerError] = useState('');
  const [orgNames, setOrgNames] = useState<Record<string, string>>({});
  const [payerNames, setPayerNames] = useState<Record<string, string>>({});
  const [payerEmails, setPayerEmails] = useState<Record<string, string>>({});
  const [payersLoaded, setPayersLoaded] = useState(false);
  const [split, setSplit] = useState<AdminSplit | null>(null);
  const [orgNamesLoaded, setOrgNamesLoaded] = useState(false);
  const [itemTexts, setItemTexts] = useState<Record<string, string>>({});

  // PERSONA-FIXES-CONTRACT 10.4: company names instead of ids (best effort, the label falls back to the short id)
  useEffect(() => {
    if (!isAdmin) return;
    let cancelled = false;
    void Promise.allSettled((['ACTIVE', 'SUSPENDED', 'PENDING', 'ARCHIVED'] as const).map(s => adminApi.organizations(s))).then(rs => {
      if (cancelled) return;
      const map: Record<string, string> = {};
      for (const r of rs) if (r.status === 'fulfilled') for (const o of r.value.data ?? []) map[o.id] = o.name;
      setOrgNames(map);
      setOrgNamesLoaded(rs.every(r => r.status === 'fulfilled'));
    });
    return () => { cancelled = true; };
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin) return;
    api.get<CommissionRate[]>('/api/admin/commission-rates')
      .then(r => { setRates(r.data); setRateLoading(false); })
      .catch(() => { setRateLoading(false); setRateError('Komisyon oranları yüklenemedi'); });
  }, [isAdmin]);

  const handleCreateRate = async (e: React.FormEvent) => {
    e.preventDefault();
    // A ref, not state: several clicks in the same render all see formSaving === false.
    if (savingRef.current) return;
    savingRef.current = true;
    setFormError('');
    setFormSuccess('');
    setFormSaving(true);
    const rateNum = parseFloat(formRate);
    if (isNaN(rateNum) || rateNum < 0 || rateNum > 100) {
      setFormError('Komisyon oranı 0-100 arasında olmalıdır.');
      setFormSaving(false);
      savingRef.current = false;
      return;
    }
    try {
      const body = {
        vertical: formVertical,
        supplierOrganizationId: formOrgId || null,
        rate: parseFloat((rateNum / 100).toFixed(4)),
        // empty = server time ("now"); the client clock is not the source of truth
        validFrom: formValidFrom ? new Date(formValidFrom).toISOString() : null,
      };
      await api.post<CommissionRate>('/api/admin/commission-rates', body);
      setFormSuccess('Komisyon oranı kaydedildi');
      setFormRate('');
      setFormOrgId('');
      setFormValidFrom('');
      // Refresh rates
      const resp = await api.get<CommissionRate[]>('/api/admin/commission-rates');
      setRates(resp.data);
    } catch (err: unknown) {
      if (err instanceof Error && 'status' in err) {
        const e2 = err as { status: number; message: string };
        setFormError(e2.message || 'Komisyon oranı kaydedilemedi');
      } else {
        setFormError('Komisyon oranı kaydedilemedi');
      }
    } finally {
      setFormSaving(false);
      savingRef.current = false;
    }
  };

  const lookupOrder = async (value: string) => {
    if (!value.trim() || ledgerLoading) return;
    setLedgerLoading(true);
    setLedgerError('');
    setLedgerData(null);
    try {
      const resp = await api.get<OrderMoney>(orderMoneyPath(value));
      setLedgerData(resp.data);
      // D136 3 and 6: payer names and the item lines (with their dates) of the order, best effort
      const payers = [...new Set(resp.data.payments.map(p => p.payerId))];
      setPayersLoaded(false);
      setSplit(null);
      void adminApi.usersByIds(payers).then(r => {
        setPayerNames(Object.fromEntries((r.data ?? []).map(u => [u.id, u.fullName || u.email])));
        setPayerEmails(Object.fromEntries((r.data ?? []).map(u => [u.id, u.email])));
        setPayersLoaded(true);
      }).catch(() => { setPayerNames({}); setPayerEmails({}); });
      if (resp.data.payments.some(p => p.split)) {
        void adminApi.orderSplit(resp.data.orderId).then(r => setSplit(r.data ?? null)).catch(() => setSplit(null));
      }
      void adminApi.orders({ code: resp.data.orderId.slice(0, 8), size: 1 }).then(r => {
        const o = (r.data?.items ?? []).find(x => x.id === resp.data.orderId);
        setItemTexts(Object.fromEntries((o?.items ?? []).map(i => [i.id, i.description])));
      }).catch(() => setItemTexts({}));
    } catch (err: unknown) {
      if (err instanceof Error && 'status' in err) {
        const e2 = err as { status: number; message: string };
        setLedgerError(e2.message || 'Hesap hareketleri yüklenemedi');
      } else {
        setLedgerError('Hesap hareketleri yüklenemedi');
      }
    } finally {
      setLedgerLoading(false);
    }
  };
  const handleLookupLedger = () => lookupOrder(ledgerOrderId);

  // /admin/payments?order=<id> opens the breakdown of that order (PERSONA-FIXES-CONTRACT 10.3)
  const openedFromLink = useRef(false);
  useEffect(() => {
    if (!isAdmin || openedFromLink.current) return;
    openedFromLink.current = true;
    const order = orderParam(window.location.search);
    if (!order) return;
    // deferred like the other loaders of the admin pages (no setState in the effect body)
    void Promise.resolve().then(() => { setLedgerOrderId(order); return lookupOrder(order); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);

  if (!isAdmin) return <AdminOnly />;

  const overrides = rates.filter(r => r.supplierOrganizationId);

  return (
    <div className="space-y-space-md">
      <PageHeader title="Ödemeler" />

      <Section id="commission" title="Komisyon oranları" bodyClassName="space-y-4">
        {!rateLoading && !rateError && verticalsWithoutDefault(rates).length > 0 && (
          <p className="rounded-lg bg-warning-container px-3 py-2 text-sm text-on-warning-container" data-testid="missing-default-rates">
            Varsayılan komisyon oranı olmayan dikeyler: {verticalsWithoutDefault(rates).map(v => VERTICAL_TR[v]).join(', ')}.
            Özel oranı olmayan işletmeler bu dikeylerde satış yapamaz. İşletmeyi onaylarken oran girilir.
          </p>
        )}

        {rateError && (
          <p role="alert" className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{rateError}</p>
        )}

        {rateLoading ? (
          <LoadingRows />
        ) : rates.length === 0 ? (
          <EmptyState icon="percent" title="Henüz komisyon oran tanımlanmamış" />
        ) : (
          <div className="space-y-4">
            {defaultRateRows(rates).length > 0 && (
              <div className="space-y-2" data-testid="default-rates">
                <h3 className="text-sm font-semibold text-on-surface">Varsayılan oranlar (tüm işletmeler)</h3>
                <DataTable
                  caption="Varsayılan oranlar"
                  rows={defaultRateRows(rates)}
                  rowKey={d => d.vertical}
                  columns={[
                    { key: 'label', header: 'Hizmet', primary: true, cell: d => d.label },
                    { key: 'percent', header: 'Komisyon', numeric: true, cell: d => <span className="font-bold text-primary">{d.percent}</span> },
                  ]}
                />
              </div>
            )}
            {overrides.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-on-surface">İşletmeye özel oranlar</h3>
                <DataTable<CommissionRate>
                  caption="İşletmeye özel oranlar"
                  rows={overrides}
                  rowKey={r => r.id}
                  columns={[
                    {
                      key: 'vertical', header: 'Hizmet', primary: true,
                      cell: r => (
                        <span className="block">
                          <span className="block font-semibold">{VERTICAL_LABELS[r.vertical] || r.vertical}</span>
                          <span className="block text-xs font-normal text-on-surface-variant" title={r.supplierOrganizationId ?? undefined}>
                            İşletme: {r.supplierOrganizationId ? orgLabelLoaded(orgNames, r.supplierOrganizationId, orgNamesLoaded) : ''}
                          </span>
                        </span>
                      ),
                    },
                    { key: 'valid', header: 'Geçerlilik', cell: r => new Date(r.validFrom).toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul' }) },
                    { key: 'rate', header: 'Komisyon', numeric: true, cell: r => <span className="font-bold text-primary">{`%${ratePercentText(r.rate)}`}</span> },
                  ]}
                />
              </div>
            )}
          </div>
        )}
      </Section>

      <Section id="new-rate" title="Yeni oran ekle">
        <form onSubmit={handleCreateRate} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Hizmet türü">
              <select value={formVertical} onChange={e => setFormVertical(e.target.value)} className={inputClass}>
                <option value="HOTEL">Otel</option>
                <option value="CAR">Araçlar</option>
                <option value="FLIGHT">Uçuşlar</option>
                <option value="BUS">Otobüs</option>
              </select>
            </Field>
            <Field label="İşletme ID (opsiyonel)">
              <input type="text" value={formOrgId} onChange={e => setFormOrgId(e.target.value)}
                placeholder="UUID veya boş bırakın" className={inputClass} />
            </Field>
            <Field label="Komisyon oranı (%)">
              <input type="number" step="0.01" min="0" max="100" value={formRate} onChange={e => setFormRate(e.target.value)}
                placeholder="Örn: 15" className={inputClass} />
            </Field>
            <Field label="Geçerlilik başlangıcı (opsiyonel)">
              <input type="datetime-local" value={formValidFrom} onChange={e => setFormValidFrom(e.target.value)} className={inputClass} />
            </Field>
          </div>
          {formError && <p role="alert" className="text-sm text-error">{formError}</p>}
          {formSuccess && <p role="status" className="text-sm text-success">{formSuccess}</p>}
          <div className="flex justify-end border-t border-outline-variant pt-4">
            <Button type="submit" disabled={formSaving}>
              {formSaving ? 'Kaydediliyor...' : 'Oran kaydet'}
            </Button>
          </div>
        </form>
      </Section>

      <Section id="ledger" title="Hesap hareketleri" bodyClassName="space-y-4">
        <div className="flex gap-2">
          <input
            type="text"
            aria-label="Sipariş kodu veya numarası"
            value={ledgerOrderId}
            onChange={e => setLedgerOrderId(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleLookupLedger()}
            placeholder="Sipariş kodu (8d6fb3f9) veya tam numara"
            className={`${inputClass} flex-1`}
          />
          <Button type="button" icon="search" onClick={handleLookupLedger} disabled={ledgerLoading}>
            Ara
          </Button>
        </div>

        {ledgerError && (
          <p role="alert" className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{ledgerError}</p>
        )}

        {ledgerLoading && <LoadingRows />}

        {ledgerData && (
          <div className="space-y-3" data-testid="order-money">
            <div className="rounded-xl border border-outline-variant bg-surface-container-low p-4 space-y-2">
              <p className="text-xs text-on-surface-variant">Sipariş</p>
              <p className="num break-all text-sm text-on-surface">{ledgerData.orderId}</p>
              <ul className="space-y-1 text-sm" aria-label="Ödemeler">
                {ledgerData.payments.map(p => (
                  <li key={p.intentId} data-testid="order-money-payment">
                    {payerEmails[p.payerId]
                      ? <Link className="text-primary underline" href={`/admin/customers?q=${encodeURIComponent(payerEmails[p.payerId])}`}>{payerLabel(p.payerId, payerNames, payersLoaded)}</Link>
                      : payerLabel(p.payerId, payerNames, payersLoaded)}{p.split ? ' (bölünmüş ödemenin payı)' : ''}: <span className="tabular-nums">{money(p.amount, p.currency ?? ledgerData.currency)}</span>
                    {' '}· {intentStatusText(p.status) || p.status}
                    {Number(p.serviceFeeAmount) > 0 && <> · hizmet bedeli <span className="tabular-nums">{money(p.serviceFeeAmount, p.currency ?? ledgerData.currency)}</span></>}
                    {Number(p.refundedAmount) > 0 && <> · iade <span className="tabular-nums">{money(p.refundedAmount, p.currency ?? ledgerData.currency)}</span></>}
                  </li>
                ))}
              </ul>
              {split && (
                <div className="space-y-1 text-sm" data-testid="order-money-split">
                  <p className="text-on-surface">Bölüşülen hesap ({splitStatusText(split.status)}){split.deadlineAt ? `, son ödeme ${istanbulDateTime(split.deadlineAt)}` : ''}{split.ownerDisplayName ? `, düzenleyen ${split.ownerDisplayName}` : ''}</p>
                  <ul className="space-y-0.5">
                    {split.shares.map(sh => (
                      <li key={sh.shareId}>
                        {sh.displayName ?? 'Katılımcı'}: <span className="tabular-nums">{money(sh.amount, sh.currency ?? split.currency)}</span> · {shareStatusText(sh.status)}
                        {sh.paidAt ? ` (${istanbulDateTime(sh.paidAt)}${sh.paidByDisplayName && sh.paidByDisplayName !== sh.displayName ? `, ödeyen ${sh.paidByDisplayName}` : ''})` : ''}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <ul className="space-y-1 text-sm" aria-label="Kalemler">
                {ledgerData.items.map(it => (
                  <li key={it.orderItemId} data-testid="order-money-item">
                    {VERTICAL_LABELS[it.vertical] || it.vertical}
                    {it.supplierOrganizationId ? ` · ${orgLabelLoaded(orgNames, it.supplierOrganizationId, orgNamesLoaded)}` : ''}: <span className="tabular-nums">{money(it.charged, ledgerData.currency)}</span>
                    {' '}· {ESCROW_LABEL[it.escrowStatus] ?? it.escrowStatus}{it.settlementReason && SETTLEMENT_LABEL[it.settlementReason] ? ` (${SETTLEMENT_LABEL[it.settlementReason]})` : ''}
                    {it.escrowStatus !== 'REFUNDED' && Number(it.commissionAmount) > 0 && <> · komisyon <span className="tabular-nums">{money(it.commissionAmount, ledgerData.currency)}</span>{it.commissionRate != null ? ` (%${Math.round(Number(it.commissionRate) * 10000) / 100})` : ''}</>}
                    {it.escrowStatus !== 'REFUNDED' && Number(it.withholdingTaxAmount) > 0 && <> · stopaj <span className="tabular-nums">{money(it.withholdingTaxAmount, ledgerData.currency)}</span></>}
                    {it.escrowStatus !== 'REFUNDED' && Number(it.supplierAmount) > 0 && <> · hakediş <span className="tabular-nums">{money(it.supplierAmount, ledgerData.currency)}</span></>}
                    {itemTaxLine(it, v => money(v, ledgerData.currency)) && <span className="block text-xs text-on-surface-variant" data-testid="order-money-tax">{itemTaxLine(it, v => money(v, ledgerData.currency))}</span>}
                    {it.escrowStatus === 'HELD' && <span className="block text-xs text-on-surface-variant" data-testid="order-money-held">{heldReason(it.vertical)}{itemTexts[it.orderItemId] ? ` · ${itemTexts[it.orderItemId]}` : ''}</span>}
                  </li>
                ))}
              </ul>
              <dl className="grid grid-cols-2 gap-x-6 gap-y-1 border-t border-outline-variant pt-2 text-sm sm:max-w-md" data-testid="order-money-totals">
                {totalLines(ledgerData.totals).map(l => (
                  <div key={l.label} className="contents">
                    <dt className="text-on-surface-variant">{l.label}</dt>
                    <dd className="text-right tabular-nums">{money(l.amount, ledgerData.currency)}</dd>
                  </div>
                ))}
              </dl>
              <p className="text-xs text-on-surface-variant" data-testid="order-money-formula">{MONEY_FORMULA_TEXT}</p>
              <p className={`text-sm font-semibold ${ledgerData.balanced ? 'text-success' : 'text-error'}`} role={ledgerData.balanced ? 'status' : 'alert'}
                data-testid="order-money-balance">{balanceText(ledgerData)}</p>
            </div>
            <DataTable<OrderMoneyLedgerEntry>
              caption="Hesap hareketleri"
              rows={ledgerData.ledger}
              rowKey={entry => entry.entryId}
              empty={<EmptyState bare icon="receipt_long" title="Bu sipariş için hesap hareketi bulunamadı" />}
              columns={[
                { key: 'time', header: 'Zaman', cell: entry => <span className="text-xs text-on-surface-variant">{new Date(entry.occurredAt).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' })}</span> },
                { key: 'account', header: 'Hesap', primary: true, cell: entry => accountLabel(entry.account) },
                { key: 'debit', header: 'Borç', numeric: true, cell: entry => (Number(entry.debitAmount) > 0 ? Number(entry.debitAmount).toFixed(2) : '-') },
                { key: 'credit', header: 'Alacak', numeric: true, cell: entry => (Number(entry.creditAmount) > 0 ? Number(entry.creditAmount).toFixed(2) : '-') },
                { key: 'desc', header: 'Açıklama', cell: entry => { const d = ledgerDescription(entry.description); return <span className="block max-w-[200px] truncate text-xs text-on-surface-variant" title={d.title}>{d.text}</span>; } },
              ]}
            />
          </div>
        )}
      </Section>
      <ReconciliationSection onNoteSaved={() => setQueueReload(n => n + 1)} />
      <ReconciliationQueueSection reload={queueReload} />
    </div>
  );
}
