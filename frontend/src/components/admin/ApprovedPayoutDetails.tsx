'use client';

/**
 * A way back from a wrong approval (w1-operasyon 01.01.2027): VERIFIED bank accounts and ACTIVE payout details can be
 * taken back with a reason. The company gets the same mail as for a rejection. The server refuses a bank account while
 * a payout to it is open or on its way (BANK_ACCOUNT_IN_USE); a taken back payout profile stops new payments to the
 * company until it is approved again.
 */
import { matchesQuery } from '@/lib/admin-review';
import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '@/lib/api';
import { adminApi, type AdminBankAccount } from '@/lib/admin';
import { adminProfileApi, profileItems, type PayoutProfile } from '@/lib/payout-profile';
import { Button, DataTable, EmptyState, Section } from '@/components/panel';
import { ReasonDialog } from '@/components/admin/ReviewDialogs';
import { istanbulDateTime } from '@/lib/istanbul-time';

export const UNDO_ERROR_TEXT: Record<string, string> = {
  BANK_ACCOUNT_IN_USE: 'Bu hesaba açık veya yolda bir ödeme var. Ödeme kapanmadan onay geri alınamaz.',
  INVALID_STATE_TRANSITION: 'Kayıt bu arada değişti. Listeyi yenileyip tekrar deneyin.',
};

type Target = { kind: 'bank'; account: AdminBankAccount } | { kind: 'profile'; profile: PayoutProfile };

/** query: the page's search (D134), matched against company name, holder, title and IBAN end. */
export function ApprovedPayoutDetails({ orgName, query = '' }: { orgName: (organizationId: string) => string; query?: string }) {
  const [banks, setBanks] = useState<AdminBankAccount[] | null>(null);
  const [profiles, setProfiles] = useState<PayoutProfile[] | null>(null);
  const [target, setTarget] = useState<Target | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [b, p] = await Promise.allSettled([adminApi.bankAccounts('VERIFIED'), adminProfileApi.list('ACTIVE')]);
    setBanks(b.status === 'fulfilled' ? (Array.isArray(b.value.data) ? b.value.data : b.value.data?.items ?? []) : []);
    setProfiles(p.status === 'fulfilled' ? profileItems(p.value.data) : []);
  }, []);

  useEffect(() => {
    let alive = true;
    void Promise.resolve().then(() => { if (alive) return load(); });
    return () => { alive = false; };
  }, [load]);

  async function undo(reason: string) {
    if (!target) return;
    setBusy(true);
    setError(null);
    try {
      if (target.kind === 'bank') await adminApi.rejectBankAccount(target.account.id, reason);
      else await adminProfileApi.reject(target.profile.id, reason);
      setNotice('Onay geri alındı. İşletmeye ret bildirimi gönderildi.');
      setTarget(null);
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? UNDO_ERROR_TEXT[e.code ?? ''] ?? e.message : 'İşlem tamamlanamadı.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section title="Onaylı ödeme bilgileri" description="Yanlışlıkla onaylanan bir banka hesabının veya ödeme alma bilgisinin onayını gerekçeyle geri alın.">
      <div className="space-y-4">
        {notice && <p role="status" className="rounded-lg bg-success-container px-3 py-2 text-sm text-on-success-container">{notice}</p>}
        {error && <p role="alert" className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{error}</p>}
        <DataTable<AdminBankAccount> caption="Onaylı banka hesapları" rows={(banks ?? []).filter(a => matchesQuery(query, orgName(a.organizationId), a.accountHolderName, a.maskedIban))} loading={banks === null} rowKey={a => a.id}
          empty={<EmptyState bare icon="account_balance" title="Onaylı banka hesabı yok." />}
          columns={[
            { key: 'org', header: 'İşletme', primary: true, cell: a => orgName(a.organizationId) },
            { key: 'iban', header: 'IBAN', cell: a => <span className="num">{a.maskedIban}</span> },
            { key: 'at', header: 'Onay', cell: a => istanbulDateTime(a.verifiedAt) },
          ]}
          actions={a => <Button type="button" variant="ghost" onClick={() => setTarget({ kind: 'bank', account: a })}>Onayı geri al</Button>} />
        <DataTable<PayoutProfile> caption="Onaylı ödeme alma bilgileri" rows={(profiles ?? []).filter(p => matchesQuery(query, orgName(p.organizationId), p.legalTitle))} loading={profiles === null} rowKey={p => p.id}
          empty={<EmptyState bare icon="badge" title="Onaylı ödeme alma bilgisi yok." />}
          columns={[
            { key: 'org', header: 'İşletme', primary: true, cell: p => orgName(p.organizationId) },
            { key: 'title', header: 'Unvan', cell: p => p.legalTitle },
          ]}
          actions={p => <Button type="button" variant="ghost" onClick={() => setTarget({ kind: 'profile', profile: p })}>Onayı geri al</Button>} />
      </div>
      {target && (
        <ReasonDialog title={target.kind === 'bank' ? 'Banka hesabının onayını geri al' : 'Ödeme alma bilgisinin onayını geri al'}
          text={target.kind === 'bank'
            ? 'Hesap reddedilir, işletme yeni bir IBAN girene kadar ödeme talep edemez. Gerekçe işletmeye gösterilir.'
            : 'Bilgiler reddedilir. Yeniden onaylanana kadar işletmenin ürünlerine ödeme alınmaz. Gerekçe işletmeye gösterilir.'}
          confirmLabel="Onayı geri al" busy={busy} onClose={() => setTarget(null)} onConfirm={r => void undo(r)} />
      )}
    </Section>
  );
}
