'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ApiError } from '@/lib/api';
import { useSingleFlight } from '@/lib/use-single-flight';
import {
  LEGAL_FORM_LABEL, adminProfileApi, profileBadge, reviewPayoutProfiles, syncErrorText, type PayoutProfile,
} from '@/lib/payout-profile';
import { BANK_STATUS_LABEL } from '@/lib/partner';
import { formatDate } from '@/lib/utils';
import { withholdingStatusText } from '@/lib/withholding';
import { reasonValid } from '@/lib/admin-review';
import { Button, Card, EmptyState, Field, focusRing, inputClass, LoadingRows, Section, StatusChip } from '@/components/panel';

/** Admin review of "Ödeme alma bilgileri" (IYZICO-CONTRACT 2.4): submitted profiles and the ones whose iyzico sync failed. */
export function PayoutProfilesReview({ orgName }: { orgName: (organizationId: string) => string }) {
  const flight = useSingleFlight();
  const [items, setItems] = useState<PayoutProfile[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<PayoutProfile | null>(null);
  const [reason, setReason] = useState('');

  const load = useCallback(async () => {
    try {
      setItems(await reviewPayoutProfiles());
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Ödeme alma bilgileri yüklenemedi');
      setItems(prev => prev ?? []);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    void Promise.resolve().then(() => { if (alive) return load(); });
    return () => { alive = false; };
  }, [load]);

  const act = async (p: PayoutProfile, kind: 'approve' | 'retry' | 'reject', text?: string) => {
    await flight(`profile-${kind}:${p.id}`, async () => {
      setBusy(p.id);
      setNotice(null);
      try {
        if (kind === 'approve') await adminProfileApi.approve(p.id);
        else if (kind === 'retry') await adminProfileApi.retrySync(p.id);
        else await adminProfileApi.reject(p.id, text ?? '');
        setRejecting(null);
        setReason('');
        setNotice(kind === 'reject' ? 'Bilgiler reddedildi.' : kind === 'retry' ? 'iyzico kaydı yeniden denendi.' : 'Bilgiler onaylandı.');
        await load();
      } catch (e) {
        setError(e instanceof ApiError ? e.message : 'İşlem tamamlanamadı');
        await load();
      } finally { setBusy(null); }
    });
  };

  return (
    <div data-testid="payout-profiles-review">
    <Section id="payout-profiles" title="Ödeme alma bilgileri" bodyClassName="space-y-3">
      {notice && <p role="status" className="rounded-lg bg-success-container px-3 py-2 text-sm text-on-success-container">{notice}</p>}
      {error && <p role="alert" className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{error}</p>}
      {items === null ? <LoadingRows rows={2} /> : items.length === 0 ? (
        <EmptyState bare icon="badge" title="İncelenecek ödeme alma bilgisi (unvan, vergi no) yok" description="Bu yalnız ödeme alma bilgileri içindir. Onay bekleyen banka hesapları (IBAN) en üstteki cümlede sayılır ve aşağıda listelenir." />
      ) : (
        <div className="space-y-3">
          {items.map(p => {
            const badge = profileBadge(p);
            const syncText = p.status === 'SYNC_FAILED' ? syncErrorText(p.lastSyncError) : null;
            return (
              <Card key={p.id} className="space-y-3 p-4 text-sm">
                <div className="flex flex-wrap items-start justify-between gap-2" data-testid="payout-profile-review">
                  <div>
                    <p className="font-semibold text-on-surface">{orgName(p.organizationId)}</p>
                    <p className="text-xs text-on-surface-variant">{LEGAL_FORM_LABEL[p.legalForm]} · {p.legalTitle} · {formatDate(p.updatedAt)}</p>
                  </div>
                  <StatusChip tone={badge.tone}>{badge.label}</StatusChip>
                </div>
                <dl className="grid gap-x-6 gap-y-1 text-xs sm:grid-cols-2">
                  <Item k="Yetkili" v={`${p.contactFirstName} ${p.contactLastName}`} />
                  <Item k="T.C. kimlik no" v={p.identityLast4 ? `*******${p.identityLast4}` : null} />
                  <Item k="Vergi dairesi" v={p.taxOffice} />
                  <Item k="Vergi no" v={p.taxNumberLast4 ? `******${p.taxNumberLast4}` : null} />
                  <Item k="Adres" v={`${p.address}, ${p.city}`} />
                  <Item k="E-posta" v={p.email} />
                  <Item k="Cep telefonu" v={p.gsmNumber} />
                  <Item k="Stopaj" v={withholdingStatusText(p.withholdingStatus, p.exemptionReason, p.exemptionDocumentId)} />
                  <Item k="Banka hesabı"
                    v={p.bankAccount ? `${p.bankAccount.ibanMasked} · ${p.bankAccount.accountHolderName} · ${BANK_STATUS_LABEL[p.bankAccount.status]}` : 'Banka hesabı yok'} />
                </dl>
                {syncText && <p className="rounded-lg bg-error-container px-3 py-2 text-xs text-on-error-container" data-testid="profile-sync-error">{syncText}</p>}
                <div className="flex flex-wrap items-center gap-2 border-t border-outline-variant pt-3">
                  <Link href="/admin/organizations" className={`inline-flex min-h-11 items-center rounded-full px-2 text-sm font-medium text-primary underline-offset-2 transition-colors hover:bg-primary-container/60 hover:underline active:bg-primary-container ${focusRing}`}>Belgeleri incele</Link>
                  <span className="flex-1" />
                  {p.status === 'SYNC_FAILED' ? (
                    <Button disabled={busy === p.id} onClick={() => void act(p, 'retry')} data-testid="profile-retry">Yeniden dene</Button>
                  ) : (
                    <>
                      <Button disabled={busy === p.id} onClick={() => void act(p, 'approve')} data-testid="profile-approve">Onayla</Button>
                      <Button variant="danger" disabled={busy === p.id} onClick={() => { setRejecting(p); setReason(''); }} data-testid="profile-reject">Reddet</Button>
                    </>
                  )}
                </div>
                {rejecting?.id === p.id && (
                  <form className="space-y-3 rounded-lg border border-outline-variant bg-surface-container-low p-3" onSubmit={e => { e.preventDefault(); if (reasonValid(reason)) void act(p, 'reject', reason.trim()); }}>
                    <Field label="Red gerekçesi" hint="İşletme sahibi bu gerekçeyi görür. En az 3 karakter.">
                      <input className={inputClass} value={reason} onChange={e => setReason(e.target.value)} data-testid="profile-reject-reason" />
                    </Field>
                    <div className="flex justify-end gap-2">
                      <Button type="submit" variant="danger" disabled={busy === p.id || !reasonValid(reason)} data-testid="profile-reject-confirm">Reddet</Button>
                      <Button type="button" variant="ghost" onClick={() => setRejecting(null)}>Vazgeç</Button>
                    </div>
                  </form>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </Section>
    </div>
  );
}

function Item({ k, v }: { k: string; v: string | null | undefined }) {
  if (!v) return null;
  return <div><dt className="text-on-surface-variant">{k}</dt><dd className="text-on-surface">{v}</dd></div>;
}
