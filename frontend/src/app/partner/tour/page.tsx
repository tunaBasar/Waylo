'use client';

/** DECISIONS-3112 8.2 "Turlar": the agency's tours with their state, departures count and the review actions. */
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, DataTable, EmptyState, PageHeader, StatusChip, type Column } from '@/components/panel';
import { ConfirmDialog, ErrorNotice } from '@/components/packages/panel/Dialogs';
import { usePartner } from '@/lib/partner-context';
import { InsuranceReminder } from '@/components/partner/InsuranceReminder';
import {
  TOUR_STATUS_LABEL, TOUR_STATUS_TONE, durationText, formatTry, partnerTourApi, tourErrorText, type ManagedTour,
} from '@/lib/tours';

export default function PartnerToursPage() {
  const router = useRouter();
  const { organizationId } = usePartner();
  const [rows, setRows] = useState<ManagedTour[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [archiving, setArchiving] = useState<ManagedTour | null>(null);

  const load = useCallback(async () => {
    if (!organizationId) return;
    try {
      setRows((await partnerTourApi.list(organizationId)).data ?? []);
      setError(null);
    } catch (e) {
      setRows([]);
      setError(tourErrorText(e, 'Turlar yüklenemedi.'));
    }
  }, [organizationId]);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount and organization change; state is set after the response
  useEffect(() => { void load(); }, [load]);

  async function act(t: ManagedTour, action: 'submit' | 'withdraw') {
    if (!organizationId) return;
    setBusy(t.id);
    try {
      if (action === 'submit') await partnerTourApi.submit(organizationId, t.id);
      else await partnerTourApi.withdraw(organizationId, t.id);
      await load();
    } catch (e) {
      setError(tourErrorText(e, 'İşlem tamamlanamadı.'));
    } finally {
      setBusy(null);
    }
  }

  async function archive() {
    if (!organizationId || !archiving) return;
    setBusy(archiving.id);
    try {
      await partnerTourApi.archive(organizationId, archiving.id);
      setArchiving(null);
      await load();
    } catch (e) {
      setArchiving(null);
      setError(tourErrorText(e, 'Tur arşivlenemedi.'));
    } finally {
      setBusy(null);
    }
  }

  const newButton = <Button icon="add" onClick={() => router.push('/partner/tour/new')}>Yeni tur</Button>;

  const columns: Column<ManagedTour>[] = [
    {
      key: 'title', header: 'Tur', primary: true,
      cell: t => (
        <span className="block">
          <span className="block font-semibold text-on-surface">{t.title}</span>
          {t.status === 'REJECTED' && t.rejectionReason && (
            <span className="mt-0.5 block text-xs text-error">Geri gönderme gerekçesi: {t.rejectionReason}</span>
          )}
        </span>
      ),
    },
    { key: 'city', header: 'Kalkış', cell: t => t.departureCity },
    { key: 'days', header: 'Süre', cell: t => durationText(t.days, t.nights) },
    { key: 'price', header: 'Yetişkin', numeric: true, cell: t => formatTry(t.priceAdult) },
    { key: 'status', header: 'Durum', cell: t => <StatusChip tone={TOUR_STATUS_TONE[t.status]}>{TOUR_STATUS_LABEL[t.status]}</StatusChip> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Turlar"
        subtitle="Turunuzu taslak olarak hazırlayın, kapak fotoğrafı ve kalkış tarihlerini ekleyip incelemeye gönderin. Waylo onayından sonra yayına girer."
        actions={rows && rows.length > 0 ? newButton : undefined} />
      <ErrorNotice text={error} />
      <InsuranceReminder organizationId={organizationId} />
      <DataTable columns={columns} rows={rows ?? []} rowKey={t => t.id} loading={rows === null} caption="Turlar"
        empty={<EmptyState bare icon="tour" title="Henüz turunuz yok." description="İlk turunuzu ekleyin." action={newButton} />}
        actions={t => (
          <>
            <Button type="button" variant="secondary" onClick={() => router.push(`/partner/tour/${t.id}`)}>
              {t.status === 'DRAFT' || t.status === 'REJECTED' ? 'Düzenle' : 'Aç'}
            </Button>
            {(t.status === 'DRAFT' || t.status === 'REJECTED') && (
              <Button type="button" disabled={busy === t.id} onClick={() => void act(t, 'submit')}>İncelemeye gönder</Button>
            )}
            {(t.status === 'PENDING_REVIEW' || t.status === 'PUBLISHED') && (
              <Button type="button" variant="secondary" disabled={busy === t.id} onClick={() => void act(t, 'withdraw')}>
                {t.status === 'PUBLISHED' ? 'Yayından kaldır' : 'İncelemeden geri çek'}
              </Button>
            )}
            <Button type="button" variant="ghost" disabled={busy === t.id} onClick={() => setArchiving(t)}>Arşivle</Button>
          </>
        )} />
      {archiving && (
        <ConfirmDialog title="Turu arşivle" confirmLabel="Arşivle" busy={busy === archiving.id}
          text={`"${archiving.title}" arşivlenecek ve satışa açılamayacak. Satılmış gelecek kalkışları olan bir tur arşivlenemez. Devam etmek istiyor musunuz?`}
          onClose={() => setArchiving(null)} onConfirm={() => void archive()} />
      )}
    </div>
  );
}
