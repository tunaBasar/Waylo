'use client';

/**
 * DECISIONS-3112 8.3: the agency's list of travellers of one departure (paid places), with age and guardian. Like the bus
 * manifest (feedback s4, item 23): the identity number masked on the screen with "Göster", full in the print view and
 * the CSV (guide, hotel and insurance need it), guardian name and phone of minors, room, phone of the buyer.
 */
import { use, useEffect, useState } from 'react';
import { Button, DataTable, EmptyState, PageHeader, type Column } from '@/components/panel';
import { ErrorNotice } from '@/components/packages/panel/Dialogs';
import { usePartner } from '@/lib/partner-context';
import { partnerTourApi, tourErrorText, type ManifestRow as BaseRow } from '@/lib/tours';
import { ID_TYPE_LABEL, maskNumber, roomText, tourManifestCsv } from '@/lib/tour-manifest';

/** Like the bus manifest: the full identity of paid travellers, the agency needs it for the compulsory insurance. */
type ManifestRow = BaseRow & {
  identityType?: string | null; identityNumber?: string | null; nationality?: string | null;
  birthDate?: string | null; contactEmail?: string | null; singleRooms?: number | null;
};

const rowKey = (r: ManifestRow) => `${r.holdId}:${r.name}`;

function download(rows: ManifestRow[], depId: string) {
  const url = URL.createObjectURL(new Blob([tourManifestCsv(rows)], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `katilimci-listesi-${depId.slice(0, 8)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export default function DepartureTravellersPage({ params }: { params: Promise<{ id: string; depId: string }> }) {
  const { id, depId } = use(params);
  const { organizationId } = usePartner();
  const [rows, setRows] = useState<ManifestRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [shown, setShown] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!organizationId) return;
    partnerTourApi.travellers(organizationId, id, depId)
      .then(r => setRows(r.data ?? []))
      .catch(e => { setRows([]); setError(tourErrorText(e, 'Katılımcı listesi yüklenemedi.')); });
  }, [organizationId, id, depId]);

  const toggle = (k: string) => setShown(s => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  const columns: Column<ManifestRow>[] = [
    { key: 'name', header: 'Ad soyad', primary: true, cell: r => r.name },
    { key: 'age', header: 'Yaş', numeric: true, cell: r => r.age },
    { key: 'identity', header: 'Kimlik', cell: r => {
      if (!r.identityNumber) return r.identity;
      const open = shown.has(rowKey(r));
      const type = ID_TYPE_LABEL[r.identityType ?? ''] ?? r.identityType ?? '';
      return (
        <span className="inline-flex flex-wrap items-center gap-2">
          <span className="num print:hidden">{type} {open ? r.identityNumber : maskNumber(r.identityNumber)}{r.nationality ? ` (${r.nationality})` : ''}</span>
          <span className="num hidden print:inline">{type} {r.identityNumber}{r.nationality ? ` (${r.nationality})` : ''}</span>
          <Button type="button" variant="ghost" className="min-h-11 print:hidden" aria-pressed={open} onClick={() => toggle(rowKey(r))}>
            {open ? 'Gizle' : 'Göster'}
          </Button>
        </span>
      );
    } },
    { key: 'birth', header: 'Doğum tarihi', cell: r => r.birthDate ? r.birthDate.split('-').reverse().join('.') : '' },
    { key: 'guardian', header: 'Veli (ad, telefon)', cell: r => r.guardian ?? '' },
    { key: 'room', header: 'Oda', cell: r => roomText(r.singleRooms) },
    { key: 'phone', header: 'Alıcı', cell: r => [r.contactPhone, r.contactEmail].filter(Boolean).join(', ') },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Katılımcılar" back={{ href: `/partner/tour/${id}`, label: 'Tur' }}
        subtitle="Ödemesi alınmış yerler. Kimlik numaraları ekranda gizlidir, yazdırma ve CSV'de tamdır: rehber, otel ve zorunlu sigorta için kullanın, başka amaçla paylaşmayın. Kalkış günü QR Okut sayfasından müşterinin kodunu okutun."
        actions={rows && rows.length > 0 ? (
          <span className="flex flex-wrap gap-2 print:hidden">
            <Button icon="print" variant="secondary" onClick={() => window.print()}>Yazdır</Button>
            <Button icon="download" variant="secondary" onClick={() => download(rows, depId)}>CSV indir</Button>
          </span>
        ) : undefined} />
      <ErrorNotice text={error} />
      <DataTable columns={columns} rows={rows ?? []} rowKey={rowKey} loading={rows === null} caption="Katılımcılar"
        empty={<EmptyState bare icon="group" title="Bu kalkış için henüz satılmış yer yok." />} />
    </div>
  );
}
