'use client';

/** DECISIONS-3112 8.3: the agency's list of travellers of one departure (paid places), with age and guardian. */
import { use, useEffect, useState } from 'react';
import { DataTable, EmptyState, PageHeader, type Column } from '@/components/panel';
import { ErrorNotice } from '@/components/packages/panel/Dialogs';
import { usePartner } from '@/lib/partner-context';
import { partnerTourApi, tourErrorText, type ManifestRow } from '@/lib/tours';

export default function DepartureTravellersPage({ params }: { params: Promise<{ id: string; depId: string }> }) {
  const { id, depId } = use(params);
  const { organizationId } = usePartner();
  const [rows, setRows] = useState<ManifestRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!organizationId) return;
    partnerTourApi.travellers(organizationId, id, depId)
      .then(r => setRows(r.data ?? []))
      .catch(e => { setRows([]); setError(tourErrorText(e, 'Katılımcı listesi yüklenemedi.')); });
  }, [organizationId, id, depId]);

  const columns: Column<ManifestRow>[] = [
    { key: 'name', header: 'Ad soyad', primary: true, cell: r => r.name },
    { key: 'age', header: 'Yaş', numeric: true, cell: r => r.age },
    { key: 'identity', header: 'Kimlik', cell: r => r.identity },
    { key: 'guardian', header: 'Veli', cell: r => r.guardian ?? '' },
    { key: 'phone', header: 'İletişim', cell: r => r.contactPhone ?? '' },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Katılımcılar" back={{ href: `/partner/tour/${id}`, label: 'Tur' }}
        subtitle="Ödemesi alınmış yerler. Kalkış günü QR Okut sayfasından müşterinin kodunu okutun." />
      <ErrorNotice text={error} />
      <DataTable columns={columns} rows={rows ?? []} rowKey={r => `${r.holdId}:${r.name}`} loading={rows === null} caption="Katılımcılar"
        empty={<EmptyState bare icon="group" title="Bu kalkış için henüz satılmış yer yok." />} />
    </div>
  );
}
