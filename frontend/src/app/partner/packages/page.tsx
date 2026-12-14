'use client';

/** D118 "Paketlerim" (contract section 6): the organization's curated packages with state actions. */
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, DataTable, EmptyState, PageHeader, StatusChip, type Column } from '@/components/panel';
import { ConfirmDialog, ErrorNotice } from '@/components/packages/panel/Dialogs';
import { PACKAGE_STATUS_TONE } from '@/components/packages/panel/package-form';
import {
  PACKAGE_NEW_TEXT, PACKAGE_PARTNER_EMPTY_TEXT, PACKAGE_STATUS_TEXT, nightsText, partnerActionText, partnerActions, salesText,
  type ManagedCuratedPackage, type PartnerAction,
} from '@/lib/curated-packages';
import { panelErrorText, partnerPackagesApi } from '@/lib/curated-packages-panel';
import { usePartner } from '@/lib/partner-context';
import { FINANCE_FORBIDDEN_TEXT, canManagePackages } from '@/lib/partner-permissions';

export default function PartnerPackagesPage() {
  const router = useRouter();
  const { organizationId, membership, loading: wsLoading } = usePartner();
  const [rows, setRows] = useState<ManagedCuratedPackage[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [archiving, setArchiving] = useState<ManagedCuratedPackage | null>(null);
  const allowed = canManagePackages(membership);

  const load = useCallback(async () => {
    if (!organizationId) return;
    try {
      const r = await partnerPackagesApi.list(organizationId);
      setRows(r.data ?? []);
      setError(null);
    } catch (e) {
      setRows([]);
      setError(panelErrorText(e, 'Paketler yüklenemedi.'));
    }
  }, [organizationId]);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount and organization change; state is set after the response
  useEffect(() => { if (allowed) void load(); }, [load, allowed]);

  async function run(p: ManagedCuratedPackage, a: PartnerAction) {
    if (!organizationId) return;
    if (a === 'EDIT') { router.push(`/partner/packages/${p.id}`); return; }
    if (a === 'ARCHIVE') { setArchiving(p); return; }
    setBusy(p.id);
    try {
      if (a === 'SUBMIT') await partnerPackagesApi.submit(organizationId, p.id);
      else await partnerPackagesApi.withdraw(organizationId, p.id);
      await load();
    } catch (e) {
      setError(panelErrorText(e, 'İşlem tamamlanamadı.'));
    } finally {
      setBusy(null);
    }
  }

  async function archive() {
    if (!organizationId || !archiving) return;
    setBusy(archiving.id);
    try {
      await partnerPackagesApi.archive(organizationId, archiving.id);
      setArchiving(null);
      await load();
    } catch (e) {
      setArchiving(null);
      setError(panelErrorText(e, 'Paket arşivlenemedi.'));
    } finally {
      setBusy(null);
    }
  }

  const newButton = <Button icon="add" onClick={() => router.push('/partner/packages/new')}>{PACKAGE_NEW_TEXT}</Button>;

  if (!wsLoading && membership && !allowed) {
    return (
      <div className="space-y-6">
        <PageHeader title="Paketlerim" />
        <EmptyState icon="lock" title={FINANCE_FORBIDDEN_TEXT} />
      </div>
    );
  }

  const columns: Column<ManagedCuratedPackage>[] = [
    {
      key: 'title', header: 'Paket', primary: true,
      cell: p => (
        <span className="block">
          <span className="block font-semibold text-on-surface">{p.title}</span>
          {p.status === 'REJECTED' && p.rejectionReason && (
            <span className="mt-0.5 block text-xs text-error">Ret gerekçesi: {p.rejectionReason}</span>
          )}
        </span>
      ),
    },
    { key: 'city', header: 'Şehir', cell: p => p.city },
    { key: 'nights', header: 'Süre', cell: p => nightsText(p.nights) },
    { key: 'status', header: 'Durum', cell: p => <StatusChip tone={PACKAGE_STATUS_TONE[p.status]}>{PACKAGE_STATUS_TEXT[p.status]}</StatusChip> },
    { key: 'sales', header: 'Satış', numeric: true, cell: p => salesText(p.orderCount) },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Paketlerim"
        subtitle="Otelinizi ulaşım ve araçla birlikte hazır paket olarak sunun. Paketler Waylo incelemesinden sonra yayına girer."
        actions={rows && rows.length > 0 ? newButton : undefined} />
      <ErrorNotice text={error} />
      <DataTable columns={columns} rows={rows ?? []} rowKey={p => p.id} loading={rows === null} caption="Paketlerim"
        empty={<EmptyState bare icon="luggage" title={PACKAGE_PARTNER_EMPTY_TEXT} action={newButton} />}
        actions={p => partnerActions(p.status).map(a => (
          <Button key={a} type="button" variant={a === 'SUBMIT' ? 'primary' : a === 'ARCHIVE' ? 'ghost' : 'secondary'}
            disabled={busy === p.id} onClick={() => void run(p, a)}>
            {partnerActionText(a, p.status)}
          </Button>
        ))} />
      {archiving && (
        <ConfirmDialog title="Paketi arşivle" confirmLabel="Arşivle" busy={busy === archiving.id}
          text={`"${archiving.title}" arşivlenecek ve bir daha yayına alınamayacak. Devam etmek istiyor musunuz?`}
          onClose={() => setArchiving(null)} onConfirm={() => void archive()} />
      )}
    </div>
  );
}
