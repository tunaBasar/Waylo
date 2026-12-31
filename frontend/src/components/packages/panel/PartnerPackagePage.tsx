'use client';

/** D118 partner editor page body (new and edit). Edit only in DRAFT and REJECTED, read-only otherwise. */
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { usePageShown } from '@/lib/use-page-shown';
import { EmptyState, LoadingRows, PageHeader, StatusChip } from '@/components/panel';
import { PACKAGE_NEW_TEXT, PACKAGE_STATUS_TEXT, type CuratedPackageRequest, type ManagedCuratedPackage } from '@/lib/curated-packages';
import { panelErrorText, partnerPackagesApi } from '@/lib/curated-packages-panel';
import { usePartner } from '@/lib/partner-context';
import { FINANCE_FORBIDDEN_TEXT, canManagePackages } from '@/lib/partner-permissions';
import { ErrorNotice } from './Dialogs';
import { PackageEditor } from './PackageEditor';
import { PACKAGE_STATUS_TONE, formFrom } from './package-form';

const BACK = { href: '/partner/packages', label: 'Paketlerim' };

export function PartnerPackagePage({ id }: { id?: string }) {
  const router = useRouter();
  const { organizationId, membership, hotels, businessType, setHasUnsavedChanges } = usePartner();
  const [pkg, setPkg] = useState<ManagedCuratedPackage | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Back from the list after a save: a fresh editor (new: empty, existing: the reloaded package), not the sent form.
  const savedOnce = useRef(false);
  const [round, setRound] = useState(0);
  usePageShown(() => { if (savedOnce.current) { savedOnce.current = false; setRound(r => r + 1); } });

  useEffect(() => {
    if (!id || !organizationId) return;
    let off = false;
    partnerPackagesApi.get(organizationId, id)
      .then(r => { if (!off) setPkg(r.data); })
      .catch(e => { if (!off) setLoadError(panelErrorText(e, 'Paket yüklenemedi.')); });
    return () => { off = true; };
  }, [id, organizationId]);

  useEffect(() => () => setHasUnsavedChanges(false), [setHasUnsavedChanges]);

  if (membership && !canManagePackages(membership)) {
    return <div className="space-y-6"><PageHeader title="Paketlerim" back={BACK} /><EmptyState icon="lock" title={FINANCE_FORBIDDEN_TEXT} /></div>;
  }
  if (id && loadError) return <div className="space-y-6"><PageHeader title="Paket" back={BACK} /><ErrorNotice text={loadError} /></div>;
  if (id && !pkg) return <div className="space-y-6"><PageHeader title="Paket" back={BACK} /><LoadingRows rows={4} /></div>;

  const editable = !pkg || pkg.status === 'DRAFT' || pkg.status === 'REJECTED';
  const ownHotels = businessType === 'HOTEL'
    ? hotels.map(h => ({ id: h.id, name: h.name, city: h.city, starRating: h.starRating }))
    : [];

  async function save(req: CuratedPackageRequest, next: boolean) {
    if (!organizationId) return;
    const saved = pkg
      ? (await partnerPackagesApi.update(organizationId, pkg.id, req)).data
      : (await partnerPackagesApi.create(organizationId, req)).data;
    if (next && !pkg) {
      // A new draft exists now: a failed submit must not create a second one on retry, so go to its own page.
      try { await partnerPackagesApi.submit(organizationId, saved.id); } catch (e) { router.replace(`/partner/packages/${saved.id}`); throw e; }
    } else if (next) {
      await partnerPackagesApi.submit(organizationId, saved.id);
    }
    savedOnce.current = true;
    router.push('/partner/packages');
  }

  return (
    <div className="space-y-6">
      <PageHeader title={pkg ? pkg.title : PACKAGE_NEW_TEXT} back={BACK}
        subtitle={pkg && !editable
          ? 'Yayındaki veya incelemedeki paket düzenlenemez. Değiştirmek için listeden önce geri çekin veya yayından kaldırın.'
          : 'Kaydettiğiniz paket taslak olarak kalır. İncelemeye gönderdiğinizde Waylo onayından sonra yayına girer.'}
        actions={pkg ? <StatusChip tone={PACKAGE_STATUS_TONE[pkg.status]}>{PACKAGE_STATUS_TEXT[pkg.status]}</StatusChip> : undefined} />
      {pkg?.status === 'REJECTED' && pkg.rejectionReason && <ErrorNotice text={`Ret gerekçesi: ${pkg.rejectionReason}`} />}
      <PackageEditor key={`${round}-${pkg?.updatedAt ?? ''}`} initial={pkg ? formFrom(pkg) : undefined} packageId={pkg?.id} ownHotels={ownHotels} readOnly={!editable}
        owner={{ ownerType: 'PARTNER', creatorName: membership?.organizationName ?? '' }}
        nextLabel="İncelemeye gönder" onSave={save} />
    </div>
  );
}
