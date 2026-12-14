'use client';

/** D118 "Hazır paketler" (contract section 6): review queue and Waylo packages. İncelemede is the first tab. */
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { FilterChips } from '@/components/admin/FilterChips';
import { Button, DataTable, EmptyState, PageHeader, StatusChip, Toolbar, focusRing, type Column } from '@/components/panel';
import { ConfirmDialog, ErrorNotice, ReasonDialog } from '@/components/packages/panel/Dialogs';
import { ADMIN_STATUS_TABS, PACKAGE_STATUS_TONE } from '@/components/packages/panel/package-form';
import {
  PACKAGE_STATUS_TEXT, PACKAGE_WAYLO_NEW_TEXT, adminActionText, adminActions, nightsText, salesText,
  type AdminAction, type ManagedCuratedPackage, type PackageOwnerType, type PackageStatus,
} from '@/lib/curated-packages';
import { adminPackagesApi, panelErrorText } from '@/lib/curated-packages-panel';

const SIZE = 20;
type OwnerKey = 'ALL' | PackageOwnerType;
const OWNER_OPTIONS: ReadonlyArray<{ key: OwnerKey; label: string }> = [
  { key: 'ALL', label: 'Tümü' }, { key: 'PARTNER', label: 'İşletme paketleri' }, { key: 'WAYLO', label: 'Waylo paketleri' },
];
const STATUS_OPTIONS = ADMIN_STATUS_TABS.map(s => ({ key: s, label: PACKAGE_STATUS_TEXT[s] }));

export default function AdminPackagesPage() {
  const router = useRouter();
  const [status, setStatus] = useState<PackageStatus>('PENDING_REVIEW');
  const [owner, setOwner] = useState<OwnerKey>('ALL');
  const [page, setPage] = useState(0);
  const [data, setData] = useState<{ items: ManagedCuratedPackage[]; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{ kind: 'REJECT' | 'ARCHIVE'; pkg: ManagedCuratedPackage } | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await adminPackagesApi.list({ status, ownerType: owner === 'ALL' ? null : owner, page, size: SIZE });
      setData({ items: r.data?.items ?? [], total: r.data?.total ?? 0 });
      setError(null);
    } catch (e) {
      setData({ items: [], total: 0 });
      setError(panelErrorText(e, 'Paketler yüklenemedi.'));
    }
  }, [status, owner, page]);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount and filter change; state is set after the response
  useEffect(() => { void load(); }, [load]);

  async function act(p: ManagedCuratedPackage, call: () => Promise<unknown>) {
    setBusy(p.id);
    try {
      await call();
      setDialog(null);
      await load();
    } catch (e) {
      setDialog(null);
      setError(panelErrorText(e, 'İşlem tamamlanamadı.'));
    } finally {
      setBusy(null);
    }
  }

  function run(p: ManagedCuratedPackage, a: AdminAction) {
    if (a === 'EDIT') router.push(`/admin/packages/${p.id}`);
    else if (a === 'PUBLISH') void act(p, () => adminPackagesApi.publish(p.id));
    else if (a === 'UNPUBLISH') void act(p, () => adminPackagesApi.unpublish(p.id));
    else setDialog({ kind: a === 'REJECT' ? 'REJECT' : 'ARCHIVE', pkg: p });
  }

  const columns: Column<ManagedCuratedPackage>[] = [
    {
      key: 'title', header: 'Paket', primary: true,
      cell: p => (
        <button type="button" onClick={() => router.push(`/admin/packages/${p.id}`)}
          className={`block min-h-11 rounded text-left font-semibold text-primary underline-offset-2 hover:underline ${focusRing}`}>
          {p.title}
          {p.status === 'REJECTED' && p.rejectionReason && (
            <span className="mt-0.5 block text-xs font-normal text-error">Gerekçe: {p.rejectionReason}</span>
          )}
        </button>
      ),
    },
    { key: 'creator', header: 'Hazırlayan', cell: p => (p.ownerType === 'WAYLO' ? 'Waylo' : p.creatorName) },
    { key: 'city', header: 'Şehir', cell: p => p.city },
    { key: 'nights', header: 'Süre', cell: p => nightsText(p.nights) },
    { key: 'status', header: 'Durum', cell: p => <StatusChip tone={PACKAGE_STATUS_TONE[p.status]}>{PACKAGE_STATUS_TEXT[p.status]}</StatusChip> },
    { key: 'sales', header: 'Satış', numeric: true, cell: p => salesText(p.orderCount) },
  ];

  const total = data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / SIZE));

  return (
    <div className="space-y-6">
      <PageHeader title="Hazır paketler" subtitle="İşletmelerin gönderdiği paketleri inceleyin ve Waylo paketlerini yönetin."
        actions={<Button icon="add" onClick={() => router.push('/admin/packages/new')}>{PACKAGE_WAYLO_NEW_TEXT}</Button>} />
      <Toolbar>
        <FilterChips label="Durum" options={STATUS_OPTIONS} value={status} onChange={s => { setStatus(s); setPage(0); setData(null); }} />
        <FilterChips label="Hazırlayan" options={OWNER_OPTIONS} value={owner} onChange={o => { setOwner(o); setPage(0); setData(null); }} />
      </Toolbar>
      <ErrorNotice text={error} />
      <DataTable columns={columns} rows={data?.items ?? []} rowKey={p => p.id} loading={data === null} caption="Hazır paketler"
        empty={<EmptyState bare icon="luggage" title={`${PACKAGE_STATUS_TEXT[status]} durumunda paket yok.`} />}
        actions={p => adminActions(p).map(a => (
          <Button key={a} type="button" disabled={busy === p.id}
            variant={a === 'PUBLISH' ? 'primary' : a === 'ARCHIVE' ? 'ghost' : a === 'REJECT' ? 'danger' : 'secondary'}
            onClick={() => run(p, a)}>
            {adminActionText(a, p)}
          </Button>
        ))} />
      {pages > 1 && (
        <div className="flex items-center justify-end gap-2 text-sm text-on-surface-variant">
          <Button type="button" variant="secondary" icon="chevron_left" disabled={page === 0} onClick={() => setPage(page - 1)}>Önceki</Button>
          <span className="tabular-nums">{page + 1} / {pages}</span>
          <Button type="button" variant="secondary" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Sonraki</Button>
        </div>
      )}
      {dialog?.kind === 'REJECT' && (
        <ReasonDialog title={adminActionText('REJECT', dialog.pkg)} confirmLabel={adminActionText('REJECT', dialog.pkg)}
          busy={busy === dialog.pkg.id} onClose={() => setDialog(null)}
          onConfirm={reason => void act(dialog.pkg, () => adminPackagesApi.reject(dialog.pkg.id, reason))} />
      )}
      {dialog?.kind === 'ARCHIVE' && (
        <ConfirmDialog title="Paketi arşivle" confirmLabel="Arşivle" busy={busy === dialog.pkg.id}
          text={`"${dialog.pkg.title}" arşivlenecek ve bir daha yayına alınamayacak. Devam etmek istiyor musunuz?`}
          onClose={() => setDialog(null)} onConfirm={() => void act(dialog.pkg, () => adminPackagesApi.archive(dialog.pkg.id))} />
      )}
    </div>
  );
}
