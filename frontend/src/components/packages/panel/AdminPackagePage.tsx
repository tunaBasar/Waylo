'use client';

/**
 * D118 admin editor page body. New = a WAYLO draft ("Yeni Waylo paketi"); WAYLO drafts are editable and can be
 * published from here; every other package (partner packages, published Waylo packages) is read-only.
 */
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { usePageShown } from '@/lib/use-page-shown';
import { LoadingRows, PageHeader, StatusChip } from '@/components/panel';
import { PACKAGE_STATUS_TEXT, PACKAGE_WAYLO_NEW_TEXT, creatorText, salesText, type CuratedPackageRequest, type ManagedCuratedPackage } from '@/lib/curated-packages';
import { adminPackagesApi, panelErrorText } from '@/lib/curated-packages-panel';
import { ErrorNotice } from './Dialogs';
import { PackageEditor } from './PackageEditor';
import { PACKAGE_STATUS_TONE, formFrom } from './package-form';

const BACK = { href: '/admin/packages', label: 'Hazır paketler' };

export function AdminPackagePage({ id }: { id?: string }) {
  const router = useRouter();
  const [pkg, setPkg] = useState<ManagedCuratedPackage | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Back from the list after a save: a fresh editor (new: empty, existing: the reloaded package), not the sent form.
  const savedOnce = useRef(false);
  const [round, setRound] = useState(0);
  usePageShown(() => { if (savedOnce.current) { savedOnce.current = false; setRound(r => r + 1); } });

  useEffect(() => {
    if (!id) return;
    let off = false;
    adminPackagesApi.get(id)
      .then(r => { if (!off) setPkg(r.data); })
      .catch(e => { if (!off) setLoadError(panelErrorText(e, 'Paket yüklenemedi.')); });
    return () => { off = true; };
  }, [id]);

  if (id && loadError) return <div className="space-y-6"><PageHeader title="Paket" back={BACK} /><ErrorNotice text={loadError} /></div>;
  if (id && !pkg) return <div className="space-y-6"><PageHeader title="Paket" back={BACK} /><LoadingRows rows={4} /></div>;

  const editable = !pkg || (pkg.ownerType === 'WAYLO' && pkg.status === 'DRAFT');

  async function save(req: CuratedPackageRequest, next: boolean) {
    const saved = pkg ? (await adminPackagesApi.update(pkg.id, req)).data : (await adminPackagesApi.create(req)).data;
    if (next && !pkg) {
      try { await adminPackagesApi.publish(saved.id); } catch (e) { router.replace(`/admin/packages/${saved.id}`); throw e; }
    } else if (next) {
      await adminPackagesApi.publish(saved.id);
    }
    savedOnce.current = true;
    router.push('/admin/packages');
  }

  const subtitle = pkg
    ? `${creatorText(pkg)} · ${salesText(pkg.orderCount)}${editable ? '' : ' · Bu paket burada düzenlenemez; işlemleri listeden yapın.'}`
    : 'Waylo adına hazır paket oluşturun. Kaydettiğiniz paket taslak kalır, yayınladığınızda müşterilere görünür.';

  return (
    <div className="space-y-6">
      <PageHeader title={pkg ? pkg.title : PACKAGE_WAYLO_NEW_TEXT} back={BACK} subtitle={subtitle}
        actions={pkg ? <StatusChip tone={PACKAGE_STATUS_TONE[pkg.status]}>{PACKAGE_STATUS_TEXT[pkg.status]}</StatusChip> : undefined} />
      {pkg?.rejectionReason && pkg.status === 'REJECTED' && <ErrorNotice text={`Gerekçe: ${pkg.rejectionReason}`} />}
      <PackageEditor key={`${round}-${pkg?.updatedAt ?? ''}`} initial={pkg ? formFrom(pkg) : undefined} packageId={pkg?.id} readOnly={!editable}
        owner={pkg ? { ownerType: pkg.ownerType, creatorName: pkg.creatorName } : { ownerType: 'WAYLO', creatorName: 'Waylo' }}
        nextLabel="Yayınla" onSave={save} />
    </div>
  );
}
