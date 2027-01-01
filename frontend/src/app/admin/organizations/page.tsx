'use client';

import { useCallback, useEffect, useState } from 'react';
import { useToast } from '@/components/Toast';
import { useSingleFlight } from '@/lib/use-single-flight';
import { api } from '@/lib/api';
import {
  VERTICAL_TR, hasIdenticalOverride, keepTypedPercent, parseCommissionPercent, prefillPercent, verticalOf, type RateRow,
} from '@/lib/commission';
import { adminApi, type AdminOrganization, type OrgFilter } from '@/lib/admin';
import { submissionLabel } from '@/lib/org-application';
import { ORG_STATUSES as STATUSES, ORG_TONE as TONE, SUSPEND_GOES_ON, SUSPEND_STOPS, orgActions, orgStatusLabel } from '@/lib/org-status';
import { Button, DataTable, EmptyState, Field, LoadingRows, PageHeader, StatusChip, Toolbar, inputClass } from '@/components/panel';
import { FilterChips } from '@/components/admin/FilterChips';
import { MoreRows } from '@/components/admin/MoreRows';
import { ReasonDialog } from '@/components/admin/ReviewDialogs';
import { useUsers, userLabel } from '@/components/admin/useUsers';
import { newestTaxNumbers, taxNumberKind, type TaxDocRow } from '@/lib/admin-review';
import { adminTourApi } from '@/lib/tours';
import { BUSINESS_TYPE_TEXT } from '@/lib/admin-labels';
import { getAdminCarDocuments } from '@/lib/car';
import { adminBusApi } from '@/lib/bus';
import { adminHotelDocumentsApi } from '@/lib/hotel-documents';

const BUSINESS_LABEL = BUSINESS_TYPE_TEXT;
const LEGAL_LABEL: Record<string, string> = { COMPANY: 'Şirket', INDIVIDUAL: 'Şahıs' };

function fmtDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Only what the API returns: business type, legal type, created date, owner. */
function orgDetails(o: AdminOrganization): string {
  const parts: string[] = [];
  if (o.businessType) parts.push(BUSINESS_LABEL[o.businessType] ?? o.businessType);
  if (o.legalType) parts.push(LEGAL_LABEL[o.legalType] ?? o.legalType);
  if (o.createdAt) parts.push(`Başvuru: ${fmtDateTime(o.createdAt)}`);
  if (o.ownerName || o.ownerEmail) parts.push(`Sahip: ${[o.ownerName, o.ownerEmail].filter(Boolean).join(' · ')}`);
  return parts.join(' · ');
}

/** Tax certificates of every service, for the newest tax number per organization (5.8). A failing service is skipped. */
async function loadTaxRows(): Promise<TaxDocRow[]> {
  const results = await Promise.allSettled([
    getAdminCarDocuments().then(r => (r.data ?? []) as unknown as TaxDocRow[]),
    adminBusApi.documents().then(r => (r.data ?? []).map(i => i.document as unknown as TaxDocRow)),
    ...(['PENDING', 'APPROVED', 'REJECTED'] as const).map(s => adminHotelDocumentsApi.list(s).then(r => (r.data ?? []) as unknown as TaxDocRow[])),
    adminTourApi.documents().then(r => (r.data ?? []) as TaxDocRow[]),
  ]);
  return results.flatMap(r => (r.status === 'fulfilled' ? r.value : []));
}

type ReasonAction = { org: AdminOrganization; kind: 'return' | 'suspend' | 'reinstate' };

export default function AdminOrganizationsPage() {
  const toast = useToast();
  const flight = useSingleFlight();
  const [status, setStatus] = useState<OrgFilter>('PENDING');
  const [orgs, setOrgs] = useState<AdminOrganization[]>([]);
  const [orgTotal, setOrgTotal] = useState(0);
  const [orgPage, setOrgPage] = useState(0);
  const [moreOrgs, setMoreOrgs] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [reasonFor, setReasonFor] = useState<ReasonAction | null>(null);
  const [approving, setApproving] = useState<string | null>(null);
  const [percent, setPercent] = useState('');
  const [editRate, setEditRate] = useState(false);
  const [taxNumbers, setTaxNumbers] = useState<Record<string, string>>({});
  const deciders = useUsers(orgs.map(o => o.statusChangedBy));

  useEffect(() => {
    let cancelled = false;
    void loadTaxRows().then(rows => { if (!cancelled) setTaxNumbers(newestTaxNumbers(rows)); });
    return () => { cancelled = true; };
  }, []);
  const [approveError, setApproveError] = useState<string | null>(null);
  const [rateRows, setRateRows] = useState<RateRow[]>([]);

  const load = useCallback(async (s: OrgFilter) => {
    setLoading(true);
    try {
      const r = await adminApi.organizationPage(s, 0);
      setOrgs(r.data ?? []);
      setOrgTotal(typeof r.total === 'number' ? r.total : (r.data ?? []).length);
      setOrgPage(0);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'İşletmeler yüklenemedi');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => { if (!cancelled) return load(status); });
    return () => { cancelled = true; };
  }, [status, load]);

  async function run(id: string, action: () => Promise<unknown>, done: string, key = `org-action:${id}`) {
    if (busy) return;
    await flight(key, async () => {
      setBusy(id);
      try {
        await action();
        toast.success(done);
        setReasonFor(null);
        await load(status);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : 'İşlem başarısız');
      } finally {
        setBusy(null);
      }
    });
  }

  async function openApprove(o: AdminOrganization) {
    if (approving === o.id) { setApproving(null); return; }
    setApproveError(null);
    setPercent('');
    setEditRate(false);
    setApproving(o.id);
    try {
      const rows = (await api.get<RateRow[]>('/api/admin/commission-rates')).data ?? [];
      setRateRows(rows);
      // The rates arrive after the form is open: only prefill an untouched field, never overwrite what the admin
      // already typed (the full Playwright run caught "12,5" being wiped and the button staying disabled).
      const suggestion = prefillPercent(rows, verticalOf(o.businessType), o.id);
      setPercent(current => keepTypedPercent(current, suggestion));
    } catch {
      setRateRows([]);
      setEditRate(true);
      setApproveError('Mevcut komisyon oranları yüklenemedi, oran alanı otomatik doldurulmadı.');
    }
  }

  async function confirmApprove(o: AdminOrganization) {
    if (busy) return;
    const vertical = verticalOf(o.businessType);
    const fraction = parseCommissionPercent(percent);
    if (!vertical) { setApproveError('İşletme tipi bilinmiyor, komisyon oranı belirlenemiyor.'); return; }
    if (fraction == null) { setApproveError('Komisyon oranı 0 ile 50 arasında olmalı. Örnek: 10 veya 12,5'); return; }
    await flight(`org-approve:${o.id}`, async () => {
      setBusy(o.id);
      setApproveError(null);
      try {
        if (!hasIdenticalOverride(rateRows, vertical, o.id, fraction)) {
          try {
            await api.post('/api/admin/commission-rates', { vertical, supplierOrganizationId: o.id, rate: fraction });
          } catch (e) {
            setApproveError(`Komisyon oranı kaydedilemedi, işletme onaylanmadı: ${e instanceof Error ? e.message : 'hata'}`);
            return;
          }
        }
        try {
          await adminApi.approveOrganization(o.id);
        } catch (e) {
          setApproveError(`Komisyon oranı kaydedildi ancak onay başarısız: ${e instanceof Error ? e.message : 'hata'}. Tekrar Onayla deneyebilirsiniz.`);
          const rows = (await api.get<RateRow[]>('/api/admin/commission-rates').catch(() => null))?.data;
          if (rows) setRateRows(rows);
          return;
        }
        toast.success('İşletme onaylandı');
        setApproving(null);
        await load(status);
      } finally {
        setBusy(null);
      }
    });
  }

  return (
    <div className="space-y-space-md">
      <PageHeader title="İşletmeler" subtitle="Partner işletme başvurularını onaylayın veya askıya alın." />
      <p className="text-xs text-on-surface-variant">İşletme onayı oteli yayınlamaz, otel yayın onayı ayrı verilir.</p>
      <Toolbar>
        <FilterChips label="Durum" options={STATUSES} value={status} onChange={setStatus} />
      </Toolbar>
      {loading ? <LoadingRows /> : error ? <EmptyState icon="error" title="Yüklenemedi" description={error} />
        : (
          <DataTable<AdminOrganization>
            caption="İşletmeler"
            rows={orgs}
            rowKey={o => o.id}
            empty={<EmptyState bare icon="domain" title="Bu durumda işletme yok" />}
            columns={[
              {
                key: 'name', header: 'İşletme', primary: true,
                cell: o => (
                  <span className="block min-w-0 space-y-0.5">
                    <span className="block font-semibold text-on-surface">{o.name}</span>
                    <span className="block text-xs font-normal text-on-surface-variant" data-testid="org-details">{orgDetails(o)}</span>
                    <span className="block text-xs font-normal text-on-surface-variant" data-testid="org-application">
                      {[o.contactName, o.contactTitle, o.contactPhone].filter(Boolean).join(' · ') || 'Yetkili bilgisi yok'}
                      {' · '}<span className={o.submittedAt ? 'font-semibold text-on-surface' : ''}>{submissionLabel(o.submittedAt)}</span>
                    </span>
                    <span className="block text-xs font-normal text-on-surface-variant" data-testid="org-tax-number">
                      Vergi no: <span className="num text-on-surface">{taxNumbers[o.id] ?? 'vergi levhası henüz yüklenmedi'}</span>
                      {taxNumbers[o.id] && <span className={taxNumberKind(taxNumbers[o.id])?.tone === 'warn' ? 'text-error' : ''}> · {taxNumberKind(taxNumbers[o.id])?.text}</span>}
                    </span>
                    {o.statusReason && (
                      <span className="block text-xs font-normal text-error">
                        {o.status === 'SUSPENDED' ? 'Askıya alma nedeni' : 'Geri çevirme nedeni'}: {o.statusReason}
                      </span>
                    )}
                    {o.status === 'SUSPENDED' && (
                      <span className="block text-xs font-normal text-on-surface" data-testid="org-suspend-effects">
                        Durdu: {SUSPEND_STOPS.join(' ')} Sürüyor: {SUSPEND_GOES_ON.join(' ')}
                      </span>
                    )}
                    {o.statusChangedAt && (
                      <span className="block text-xs font-normal text-on-surface-variant">
                        Son karar: {userLabel(deciders, o.statusChangedBy) ?? 'bir yönetici'}, {fmtDateTime(o.statusChangedAt)}
                      </span>
                    )}
                    <span className="block break-all text-[11px] font-normal text-on-surface-variant" title={o.id}>{o.id}</span>
                  </span>
                ),
              },
              { key: 'status', header: 'Durum', cell: o => <StatusChip tone={TONE[o.status]}>{orgStatusLabel(o.status, o.submittedAt)}</StatusChip> },
            ]}
            actions={o => (
              <div className="flex w-full flex-col gap-3 md:items-end">
                <div className="flex flex-wrap gap-2 md:justify-end">
                    {orgActions(o.status, o.submittedAt).approve && (
                      <Button icon="check" disabled={busy === o.id}
                        onClick={() => void openApprove(o)}>Onayla</Button>
                    )}
                    {orgActions(o.status, o.submittedAt).giveBack && (
                      <Button variant="secondary" icon="undo" disabled={busy === o.id}
                        onClick={() => setReasonFor({ org: o, kind: 'return' })}>Geri çevir</Button>
                    )}
                    {orgActions(o.status, o.submittedAt).reinstate && (
                      <Button variant="secondary" icon="restart_alt" disabled={busy === o.id}
                        onClick={() => setReasonFor({ org: o, kind: 'reinstate' })}>Askıyı kaldır</Button>
                    )}
                    {orgActions(o.status, o.submittedAt).suspend && (
                      <Button variant="danger" icon="block" disabled={busy === o.id}
                        onClick={() => setReasonFor({ org: o, kind: 'suspend' })}>Askıya al</Button>
                    )}
                </div>
                {approving === o.id && (
                  <form className="flex flex-wrap items-end gap-3 text-left md:justify-end" data-testid="approve-form" onSubmit={e => { e.preventDefault(); void confirmApprove(o); }}>
                    <div className="min-w-[220px]">
                      <Field label={`Komisyon oranı (%) - ${verticalOf(o.businessType) ? VERTICAL_TR[verticalOf(o.businessType)!] : 'tip bilinmiyor'}`}
                        hint="Bu işletmeye özel oran kaydedilir, sonra işletme onaylanır.">
                        <input className={inputClass} inputMode="decimal" value={percent} autoFocus={editRate} placeholder="Örnek: 10"
                          readOnly={!editRate} aria-readonly={!editRate}
                          onChange={e => setPercent(e.target.value)} />
                      </Field>
                    </div>
                    {!editRate && (
                      <Button type="button" variant="secondary" icon="edit" onClick={() => setEditRate(true)}>Oranı değiştir</Button>
                    )}
                    <Button type="submit" icon="check" disabled={busy === o.id || !percent.trim()}>Kaydet ve onayla</Button>
                    <Button type="button" variant="ghost" onClick={() => setApproving(null)}>Vazgeç</Button>
                    {approveError && <p className="basis-full text-xs text-error">{approveError}</p>}
                  </form>
                )}
              </div>
            )}
          />
        )}
      {!loading && <MoreRows shown={orgs.length} total={orgTotal} noun="işletme" busy={moreOrgs} onMore={() => {
        setMoreOrgs(true);
        void adminApi.organizationPage(status, orgPage + 1)
          .then(r => { setOrgs(prev => [...prev, ...(r.data ?? []).filter(x => !prev.some(y => y.id === x.id))]); if (typeof r.total === 'number') setOrgTotal(r.total); setOrgPage(orgPage + 1); })
          .catch(e => setError(e instanceof Error ? e.message : 'İşletmeler yüklenemedi'))
          .finally(() => setMoreOrgs(false));
      }} />}
      {reasonFor && (
        <ReasonDialog
          title={reasonFor.kind === 'return' ? 'Başvuruyu geri çevir' : reasonFor.kind === 'reinstate' ? 'Askıyı kaldır' : 'İşletmeyi askıya al'}
          text={reasonFor.kind === 'return'
            ? 'Başvuru sahibine geri gönderilir. Başvuru sahibi gerekçeyi görür, düzeltip yeniden gönderebilir.'
            : reasonFor.kind === 'reinstate'
              ? 'İşletme yeniden satış yapar, teklifleri en geç 1 dakika içinde geri gelir.'
              : `Durur: ${SUSPEND_STOPS.join(' ')} Sürer: ${SUSPEND_GOES_ON.join(' ')} İşletme gerekçeyi görür.`}
          confirmLabel={reasonFor.kind === 'return' ? 'Geri çevir' : reasonFor.kind === 'reinstate' ? 'Askıyı kaldır' : 'Askıya al'}
          busy={busy === reasonFor.org.id}
          onClose={() => setReasonFor(null)}
          onConfirm={r => {
            const o = reasonFor.org;
            if (reasonFor.kind === 'return') void run(o.id, () => adminApi.returnOrganization(o.id, r), 'Başvuru geri çevrildi', `org-return:${o.id}`);
            else if (reasonFor.kind === 'reinstate') void run(o.id, () => adminApi.reinstateOrganization(o.id, r), 'Askı kaldırıldı', `org-reinstate:${o.id}`);
            else void run(o.id, () => adminApi.suspendOrganization(o.id, r), 'İşletme askıya alındı', `org-suspend:${o.id}`);
          }}
        />
      )}
    </div>
  );
}