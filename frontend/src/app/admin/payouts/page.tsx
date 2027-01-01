'use client';

import { useCallback, useEffect, useState } from 'react';
import { useToast } from '@/components/Toast';
import { useSingleFlight } from '@/lib/use-single-flight';
import { ApiError } from '@/lib/api';
import {
  adminApi, payoutActionsFor, reconcileWarnings, type AdminBankAccount, type AdminPayout, type AdminPayoutAction, type AdminPayoutBalance,
} from '@/lib/admin';
import {
  BANK_STATUS_LABEL, BANK_STATUS_TONE, PAYOUT_STATUS_LABEL, PAYOUT_STATUS_TONE, formatIbanGroups,
  isPayoutVersionConflict, paidAtProblem, parseAmountInput, payoutErrorMessage, toAmount,
} from '@/lib/partner';
import { formatMoney } from '@/lib/partner-car';
import { formatDate } from '@/lib/utils';
import { Button, DataTable, EmptyState, Field, focusRing, inputClass, LoadingRows, PageHeader, Section, StatusChip, Toolbar } from '@/components/panel';
import { FilterChips } from '@/components/admin/FilterChips';
import { matchesQuery } from '@/lib/admin-review';
import { PayoutProfilesReview } from '@/components/admin/PayoutProfilesReview';
import { ApprovedPayoutDetails } from '@/components/admin/ApprovedPayoutDetails';
import { PayoutDaySetting } from '@/components/admin/PayoutDaySetting';

type Tab = 'REQUESTED' | 'APPROVED' | 'PROCESSING' | 'HISTORY' | 'BANKS';
const TABS: Array<{ key: Tab; label: string; status?: string }> = [
  { key: 'REQUESTED', label: 'Talep', status: 'REQUESTED' },
  { key: 'APPROVED', label: 'Onaylı', status: 'APPROVED' },
  { key: 'PROCESSING', label: 'İşleniyor', status: 'PROCESSING' },
  { key: 'HISTORY', label: 'Geçmiş', status: 'PAID,FAILED,CANCELLED' },
  { key: 'BANKS', label: 'Ödeme alma bilgileri' },
];

type Dialog =
  | { kind: 'paid' | 'failed' | 'cancel'; payout: AdminPayout }
  | { kind: 'adjust'; orgId: string }
  | { kind: 'reject-bank'; account: AdminBankAccount };

export default function AdminPayoutsPage() {
  const toast = useToast();
  const flight = useSingleFlight();
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<Tab>('REQUESTED');
  const [payouts, setPayouts] = useState<AdminPayout[]>([]);
  const [banks, setBanks] = useState<AdminBankAccount[]>([]);
  const [orgNames, setOrgNames] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [balance, setBalance] = useState<{ orgId: string; data: AdminPayoutBalance } | null>(null);

  const load = useCallback(async (t: Tab) => {
    setLoading(true);
    try {
      if (t === 'BANKS') {
        const res = (await adminApi.bankAccounts('PENDING_VERIFICATION')).data;
        setBanks(Array.isArray(res) ? res : res.items ?? []);
      } else {
        const status = TABS.find(x => x.key === t)?.status;
        setPayouts((await adminApi.payouts({ status, size: 50 })).data.items ?? []);
      }
      setError(null);
    } catch (e) {
      setError(payoutErrorMessage(e, 'Ödemeler yüklenemedi'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => { if (!cancelled) return load(tab); });
    return () => { cancelled = true; };
  }, [tab, load]);

  // Organization names are best effort (existing admin API lists by status). Fallback is the id.
  useEffect(() => {
    let cancelled = false;
    void Promise.allSettled((['ACTIVE', 'SUSPENDED', 'PENDING', 'ARCHIVED'] as const).map(s => adminApi.organizations(s))).then(rs => {
      if (cancelled) return;
      const map: Record<string, string> = {};
      for (const r of rs) if (r.status === 'fulfilled') for (const o of r.value.data ?? []) map[o.id] = o.name;
      setOrgNames(map);
    });
    return () => { cancelled = true; };
  }, []);

  function handleError(e: unknown, fallback: string) {
    if (isPayoutVersionConflict(e)) setConflict(true);
    const msg = payoutErrorMessage(e, fallback);
    setError(msg);
    toast.error(msg);
  }

  async function act(p: AdminPayout, action: AdminPayoutAction, body: { reason?: string; reference?: string; paidAt?: string } = {}) {
    await flight(`payout-${action}:${p.id}`, async () => {
      setBusy(p.id);
      try {
        await adminApi.payoutAction(p.id, action, { ...body, expectedVersion: p.version });
        setConflict(false);
        setError(null);
        toast.success('İşlem tamamlandı');
        setDialog(null);
        await load(tab);
      } catch (e) {
        handleError(e, 'İşlem yapılamadı');
        throw e;
      } finally { setBusy(null); }
    });
  }

  async function bankAction(a: AdminBankAccount, reject?: string) {
    await flight(`bank-${reject !== undefined ? 'reject' : 'verify'}:${a.id}`, async () => {
      setBusy(a.id);
      try {
        if (reject !== undefined) await adminApi.rejectBankAccount(a.id, reject); else await adminApi.verifyBankAccount(a.id);
        toast.success('İşlem tamamlandı');
        setDialog(null);
        await load('BANKS');
      } catch (e) { handleError(e, 'İşlem yapılamadı'); throw e; } finally { setBusy(null); }
    });
  }

  async function showBalance(orgId: string) {
    try { setBalance({ orgId, data: (await adminApi.payoutBalance(orgId)).data }); } catch (e) { handleError(e, 'Bakiye yüklenemedi'); }
  }

  function runPayoutAction(p: AdminPayout, action: AdminPayoutAction) {
    // Safe: act() already toasts via handleError before rethrowing; this only stops an unhandled rejection.
    if (action === 'approve' || action === 'processing') { void act(p, action).catch(() => undefined); return; }
    setDialog({ kind: action, payout: p });
  }

  const orgName = (id: string) => orgNames[id] ?? id;

  return (
    <div className="space-y-space-md">
      <PageHeader title="Partner Ödemeleri" subtitle="Talepleri siz onaylarsınız, ödemeyi banka havalesiyle gönderip burada işaretlersiniz." />
      {tab === 'BANKS' && !loading && (
        <p className="text-sm font-semibold text-on-surface" data-testid="banks-head">
          {banks.length === 0 ? 'Onay bekleyen banka hesabı yok.' : `Onay bekleyen ${banks.length} banka hesabı var, listesi aşağıda.`}
        </p>
      )}

      <PayoutDaySetting />

      <Toolbar>
        <FilterChips label="Ödeme durumu" options={TABS} value={tab} onChange={k => { setTab(k); setBalance(null); }} />
        <Field label="Ara" hint="İşletme, hesap sahibi ya da IBAN sonu">
          <input type="search" className={inputClass} value={query} onChange={e => setQuery(e.target.value)} placeholder="Örnek: Kaya Oto" data-testid="payout-search" />
        </Field>
      </Toolbar>

      {conflict && (
        <p className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">
          Kayıt başka biri tarafından değiştirildi. <button type="button" className={`min-h-11 rounded font-semibold underline hover:no-underline active:opacity-80 ${focusRing}`} onClick={() => { setConflict(false); void load(tab); }}>Listeyi yenile</button> ve tekrar deneyin.
        </p>
      )}
      {error && !conflict && <p className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{error}</p>}

      {tab === 'BANKS' && <PayoutProfilesReview orgName={orgName} />}
      {tab === 'BANKS' && <ApprovedPayoutDetails orgName={orgName} query={query} />}
      {tab === 'BANKS' && !loading && <h2 className="text-base font-semibold text-on-surface">Banka hesapları</h2>}

      {loading ? <LoadingRows /> : tab === 'BANKS' ? (
        <DataTable<AdminBankAccount>
          caption="Banka hesapları"
          rows={banks.filter(a => matchesQuery(query, orgName(a.organizationId), a.accountHolderName, a.maskedIban))}
          rowKey={a => a.id}
          empty={<EmptyState bare icon="account_balance" title="Onay bekleyen hesap yok" />}
          columns={[
            {
              key: 'org', header: 'İşletme', primary: true,
              cell: a => (
                <span className="block space-y-0.5">
                  <span className="block font-semibold text-on-surface">{orgName(a.organizationId)}</span>
                  <span className="block text-xs font-normal text-on-surface-variant">{a.accountHolderName} · {formatDate(a.updatedAt)}</span>
                </span>
              ),
            },
            { key: 'iban', header: 'IBAN', cell: a => <BankIban account={a} /> },
            { key: 'status', header: 'Durum', cell: a => <StatusChip tone={BANK_STATUS_TONE[a.status]}>{BANK_STATUS_LABEL[a.status]}</StatusChip> },
          ]}
          actions={a => (
            <>
              {/* Safe: bankAction already toasts via handleError before rethrowing. */}
              <Button disabled={busy === a.id} onClick={() => { void bankAction(a).catch(() => undefined); }}>Onayla</Button>
              <Button variant="danger" onClick={() => setDialog({ kind: 'reject-bank', account: a })}>Reddet</Button>
            </>
          )}
        />
      ) : (
        <DataTable<AdminPayout>
          caption="Partner ödemeleri"
          rows={payouts.filter(p => matchesQuery(query, orgName(p.organizationId), p.accountHolderName, p.maskedIban, p.paymentReference ?? null))}
          rowKey={p => p.id}
          empty={<EmptyState bare icon="payments" title="Kayıt yok" />}
          columns={[
            {
              key: 'org', header: 'İşletme', primary: true,
              cell: p => (
                <span className="block space-y-0.5">
                  <span className="block font-semibold text-on-surface">{orgName(p.organizationId)}</span>
                  <span className="block text-xs font-normal text-on-surface-variant">{formatDate(p.requestedAt)} · <span className="num">{p.maskedIban}</span> · {p.accountHolderName}</span>
                  {p.bankAccountStatus && <span className="block text-xs font-normal text-on-surface-variant">Hesap: {BANK_STATUS_LABEL[p.bankAccountStatus]}</span>}
                  {p.status === 'PAID' && p.paymentReference && <span className="block text-xs font-normal text-on-surface-variant">Referans: {p.paymentReference}</span>}
                  {p.failureReason && <span className="block text-xs font-normal text-error">Neden: {p.failureReason}</span>}
                  {p.cancelReason && <span className="block text-xs font-normal text-on-surface-variant">İptal nedeni: {p.cancelReason}</span>}
                  {payoutActionsFor(p.status).hint && <span className="block text-xs font-normal text-on-surface-variant">{payoutActionsFor(p.status).hint}</span>}
                </span>
              ),
            },
            { key: 'status', header: 'Durum', cell: p => <StatusChip tone={PAYOUT_STATUS_TONE[p.status]}>{PAYOUT_STATUS_LABEL[p.status]}</StatusChip> },
            { key: 'amount', header: 'Tutar', numeric: true, cell: p => <span className="font-semibold">{formatMoney(toAmount(p.amount), p.currency)}</span> },
          ]}
          actions={p => (
            <>
              {payoutActionsFor(p.status).actions.map(spec => (
                <Button key={spec.action} variant={spec.variant === 'primary' ? undefined : spec.variant} disabled={busy === p.id}
                  onClick={() => runPayoutAction(p, spec.action)}>{spec.label}</Button>
              ))}
              <Button variant="ghost" onClick={() => { void showBalance(p.organizationId); }}>Bakiye</Button>
            </>
          )}
        />
      )}

      {balance && (
        <Section id="payout-balance" title={`${orgName(balance.orgId)} bakiye`} bodyClassName="space-y-3 text-sm"
          actions={(
            <>
              <Button variant="secondary" onClick={() => setDialog({ kind: 'adjust', orgId: balance.orgId })}>Düzeltme</Button>
              <Button variant="ghost" onClick={() => setBalance(null)}>Kapat</Button>
            </>
          )}>
          {reconcileWarnings(balance.data.balances).length === 0 ? (
            <p className="text-xs text-on-surface-variant">Mutabakat tamam.</p>
          ) : reconcileWarnings(balance.data.balances).map(w => (
            <p key={w} role="alert" className="text-xs text-error">{w}</p>
          ))}
          <DataTable
            caption="Bakiye"
            rows={balance.data.balances}
            rowKey={b => b.currency}
            columns={[
              { key: 'currency', header: 'Para birimi', primary: true, cell: b => b.currency },
              { key: 'payable', header: 'Çekilebilir', numeric: true, cell: b => formatMoney(toAmount(b.payable), b.currency) },
              { key: 'reserved', header: 'Süreçte', numeric: true, cell: b => formatMoney(toAmount(b.reserved), b.currency) },
              { key: 'paid', header: 'Ödenen', numeric: true, cell: b => formatMoney(toAmount(b.paidTotal), b.currency) },
              { key: 'owed', header: 'Borç', numeric: true, cell: b => formatMoney(toAmount(b.owed), b.currency) },
              { key: 'adjustments', header: 'Düzeltme toplamı', numeric: true, cell: b => formatMoney(toAmount(b.adjustmentsNet), b.currency) },
            ]}
          />
        </Section>
      )}

      {dialog && (dialog.kind === 'paid' || dialog.kind === 'failed' || dialog.kind === 'cancel') && (
        <PayoutDialog kind={dialog.kind} payout={dialog.payout} busy={busy === dialog.payout.id}
          onClose={() => setDialog(null)}
          onSubmit={(body) => act(dialog.payout, dialog.kind === 'failed' ? 'failed' : dialog.kind === 'paid' ? 'paid' : 'cancel', body)} />
      )}
      {dialog?.kind === 'reject-bank' && (
        <ReasonModal title="Banka hesabını reddet" label="Neden" onClose={() => setDialog(null)} busy={busy === dialog.account.id}
          onSubmit={reason => bankAction(dialog.account, reason)} />
      )}
      {dialog?.kind === 'adjust' && (
        <AdjustModal orgId={dialog.orgId} onClose={() => setDialog(null)}
          onDone={async () => { toast.success('Düzeltme kaydedildi'); setDialog(null); await showBalance(dialog.orgId); }}
          onError={e => handleError(e, 'Düzeltme kaydedilemedi')} />
      )}
    </div>
  );
}

// The revealed IBAN lives only in this component's state and is gone when it unmounts.
function BankIban({ account }: { account: AdminBankAccount }) {
  const [iban, setIban] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  async function reveal() {
    setErr(null);
    try { setIban((await adminApi.bankAccountIban(account.id)).data.iban); } catch (e) { setErr(payoutErrorMessage(e, 'IBAN alınamadı')); }
  }
  return (
    <span className="flex flex-col items-end gap-1 md:items-start">
      <span className="num text-xs text-on-surface-variant">{iban ? formatIbanGroups(iban) : account.maskedIban}</span>
      {!iban && <Button variant="ghost" icon="visibility" className="-ml-2 px-2" onClick={() => { void reveal(); }}>IBAN&apos;ı göster</Button>}
      {err && <span className="text-xs text-error">{err}</span>}
    </span>
  );
}

function Modal({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-scrim p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-md space-y-3 rounded-xl border border-outline-variant bg-surface-container-lowest p-5">
        <div className="flex items-center justify-between"><h3 className="font-semibold text-on-surface">{title}</h3>
          <button type="button" aria-label="Kapat" onClick={onClose} className={`flex h-11 w-11 items-center justify-center rounded-full text-on-surface-variant transition-colors hover:bg-surface-container-low active:bg-surface-container ${focusRing}`}><span className="material-symbols-outlined" aria-hidden="true">close</span></button></div>
        {children}
      </div>
    </div>
  );
}

function ReasonModal({ title, label, onClose, onSubmit, busy }: { title: string; label: string; onClose: () => void; onSubmit: (reason: string) => Promise<void>; busy: boolean }) {
  const [reason, setReason] = useState('');
  const valid = reason.trim().length >= 5 && reason.trim().length <= 500;
  return (
    <Modal title={title} onClose={onClose}>
      <Field label={label} hint="5 ile 500 karakter. Hesap bilgisi yazmayın."><textarea className={inputClass} rows={3} value={reason} onChange={e => setReason(e.target.value)} /></Field>
      <Button disabled={!valid || busy} onClick={() => { void onSubmit(reason.trim()).catch(() => undefined); }}>Onayla</Button>
    </Modal>
  );
}

function PayoutDialog({ kind, payout, busy, onClose, onSubmit }: {
  kind: 'paid' | 'failed' | 'cancel'; payout: AdminPayout; busy: boolean; onClose: () => void;
  onSubmit: (body: { reason?: string; reference?: string; paidAt?: string }) => Promise<void>;
}) {
  const [reference, setReference] = useState('');
  const [paidAt, setPaidAt] = useState('');
  const [iban, setIban] = useState<{ iban: string; holder: string } | null>(null);
  const [revealError, setRevealError] = useState<string | null>(null);

  // The revealed IBAN lives only in this modal's state and disappears when the modal unmounts.
  async function reveal() {
    setRevealError(null);
    try {
      const d = (await adminApi.payoutBankDetails(payout.id)).data;
      setIban({ iban: d.iban, holder: d.accountHolderName });
    } catch (e) { setRevealError(payoutErrorMessage(e, 'IBAN alınamadı')); }
  }

  if (kind !== 'paid') {
    return <ReasonModal title={kind === 'failed' ? 'Ödeme başarısız' : 'Talebi iptal et'} label="Neden" busy={busy} onClose={onClose}
      onSubmit={reason => onSubmit({ reason })} />;
  }
  const refOk = reference.trim().length >= 3 && reference.trim().length <= 100;
  const paidIso = paidAt ? new Date(paidAt) : null;
  const dateOk = !paidIso || !Number.isNaN(paidIso.getTime());
  const dateProblem = paidAtProblem(paidIso, payout.requestedAt);
  return (
    <Modal title={`Ödendi: ${formatMoney(toAmount(payout.amount), payout.currency)}`} onClose={onClose}>
      <p className="text-xs text-on-surface-variant">Havaleyi banka üzerinden yaptıktan sonra referansı girin.</p>
      {iban ? (
        <div className="rounded-lg bg-surface-container p-3 text-sm">
          <p className="num">{formatIbanGroups(iban.iban)}</p>
          <p className="text-xs text-on-surface-variant">{iban.holder}</p>
        </div>
      ) : (
        <Button variant="secondary" icon="visibility" onClick={() => { void reveal(); }}>IBAN&apos;ı göster</Button>
      )}
      {revealError && <p className="text-xs text-error">{revealError}</p>}
      <Field label="Banka referansı" hint="3 ile 100 karakter"><input className={inputClass} value={reference} onChange={e => setReference(e.target.value)} /></Field>
      <Field label="Ödeme tarihi (isteğe bağlı, talep ile şimdi arasında)" error={dateOk ? null : 'Geçersiz tarih'}>
        <input type="datetime-local" className={inputClass} value={paidAt} onChange={e => setPaidAt(e.target.value)} /></Field>
      <Button disabled={!refOk || !dateOk || busy}
        onClick={() => { if (dateProblem) { setRevealError(dateProblem); return; } void onSubmit({ reference: reference.trim(), ...(paidIso ? { paidAt: paidIso.toISOString() } : {}) }).catch(() => undefined); }}>Ödendi olarak işaretle</Button>
    </Modal>
  );
}

function AdjustModal({ orgId, onClose, onDone, onError }: { orgId: string; onClose: () => void; onDone: () => Promise<void>; onError: (e: unknown) => void }) {
  const [direction, setDirection] = useState<'DEBIT' | 'CREDIT'>('DEBIT');
  const [currency, setCurrency] = useState('TRY');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [key] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const value = parseAmountInput(amount);
  const valid = value != null && value > 0 && reason.trim().length >= 5 && /^[A-Z]{3}$/.test(currency);
  async function submit() {
    if (value == null) return;
    setBusy(true);
    try {
      await adminApi.payoutAdjustment(orgId, { currency, amount: value, direction, reason: reason.trim(), idempotencyKey: key });
      await onDone();
    } catch (e) { onError(e instanceof ApiError || e instanceof Error ? e : new Error('Düzeltme kaydedilemedi')); } finally { setBusy(false); }
  }
  return (
    <Modal title="Bakiye düzeltmesi" onClose={onClose}>
      <Field label="Yön"><select className={inputClass} value={direction} onChange={e => setDirection(e.target.value as 'DEBIT' | 'CREDIT')}>
        <option value="DEBIT">Borçlandır (DEBIT)</option><option value="CREDIT">Alacaklandır (CREDIT)</option></select></Field>
      <Field label="Para birimi"><input className={inputClass} value={currency} onChange={e => setCurrency(e.target.value.toUpperCase())} /></Field>
      <Field label="Tutar"><input className={inputClass} inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} /></Field>
      <Field label="Neden" hint="En az 5 karakter"><textarea className={inputClass} rows={2} value={reason} onChange={e => setReason(e.target.value)} /></Field>
      <Button disabled={!valid || busy} onClick={() => { void submit(); }}>Kaydet</Button>
    </Modal>
  );
}