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
import { ID_TYPE_LABEL, callPhone, groupSizes, groupText, manifestShareFile, maskNumber, personRoomText, roomText, tourManifestCsv } from '@/lib/tour-manifest';
import { ageGroupText, filterByName } from '@/lib/participants';
import { isOrgStaff } from '@/lib/business-staff';
import { ATTENDANCE_NOTE, attendanceCountText, nextAttendance, participantsEmptyText, tourAttendanceApi, withPassengerIndex, type AttendanceSheet, type AttendanceState } from '@/lib/tour-attendance';
import { specialRequestsApi, type SpecialRequestView } from '@/lib/special-requests';

/** Like the bus manifest: the full identity of paid travellers, the agency needs it for the compulsory insurance. */
type ManifestRow = BaseRow & {
  identityType?: string | null; identityNumber?: string | null; nationality?: string | null;
  birthDate?: string | null; contactEmail?: string | null; singleRooms?: number | null;
  /** z3: own phone of an adult, this person's single room, purchase number on the departure */
  phone?: string | null; singleRoom?: boolean | null; group?: number | null;
};

const rowKey = (r: ManifestRow) => `${r.holdId}:${r.name}`;

function download(rows: ManifestRow[], depId: string, withRooms = true) {
  const url = URL.createObjectURL(new Blob([tourManifestCsv(rows, withRooms)], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `katilimci-listesi-${depId.slice(0, 8)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

/** z3 item 3: the guide sends the list from the phone (WhatsApp, mail); where the browser cannot share files, nothing shows. */
async function share(rows: ManifestRow[], depId: string, withRooms: boolean) {
  const file = manifestShareFile(tourManifestCsv(rows, withRooms), depId, typeof navigator === 'undefined' ? undefined : navigator);
  if (!file) return;
  try { await navigator.share({ files: [file], title: 'Katılımcı listesi' }); } catch { /* cancelled by the user */ }
}

export default function DepartureTravellersPage({ params }: { params: Promise<{ id: string; depId: string }> }) {
  const { id, depId } = use(params);
  const { organizationId, membership } = usePartner();
  const staff = isOrgStaff(membership);
  const [query, setQuery] = useState('');
  const [rows, setRows] = useState<ManifestRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [shown, setShown] = useState<Set<string>>(new Set());
  // D147: attendance sheet, the tour's nights (no room column on a tour without a night) and the tour's special requests
  const [sheet, setSheet] = useState<AttendanceSheet | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [markError, setMarkError] = useState<string | null>(null);
  const [nights, setNights] = useState<number | null>(null);
  const [specials, setSpecials] = useState<SpecialRequestView[]>([]);

  useEffect(() => {
    if (!organizationId) return;
    partnerTourApi.travellers(organizationId, id, depId)
      .then(r => setRows(r.data ?? []))
      .catch(e => { setRows([]); setError(tourErrorText(e, 'Katılımcı listesi yüklenemedi.')); });
    tourAttendanceApi.get(organizationId, id, depId).then(r => setSheet(r.data)).catch(() => { /* the list still works */ });
    partnerTourApi.get(organizationId, id).then(r => setNights(r.data.nights)).catch(() => { /* rooms stay shown */ });
    specialRequestsApi.forPartner(organizationId, false).then(r => setSpecials((r.data ?? []).filter(x => (x.vertical as string) === 'TOUR'))).catch(() => { /* none */ });
  }, [organizationId, id, depId]);

  const stateOf = (holdId: string, idx: number) => sheet?.rows.find(x => x.holdId === holdId && x.passengerIndex === idx)?.state ?? null;
  const mark = async (holdId: string, idx: number, pressed: AttendanceState) => {
    if (!organizationId) return;
    const key = `${holdId}:${idx}`;
    setSaving(key); setMarkError(null);
    try { setSheet((await tourAttendanceApi.mark(organizationId, id, depId, holdId, idx, nextAttendance(stateOf(holdId, idx), pressed))).data); }
    catch (e) { setMarkError(tourErrorText(e, 'Kaydedilmedi, yeniden deneyin.')); }
    finally { setSaving(null); }
  };
  const specialOf = (r: ManifestRow) => specials.find(x => x.fulfillmentRef === r.holdId || x.orderId === r.orderId);

  const sizes = groupSizes(rows ?? []);
  // Only asked once the list is there, so the server render and the first client render agree.
  const canShare = rows != null && manifestShareFile('', depId, typeof navigator === 'undefined' ? undefined : navigator) != null;

  const toggle = (k: string) => setShown(s => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  const columns: Column<ManifestRow>[] = [
    { key: 'name', header: 'Ad soyad', primary: true, cell: r => (
      <span className="block">
        <span className="block">{r.name}</span>
        {specialOf(r)?.text && <span className="block text-xs text-on-surface-variant" data-testid="tour-special">Özel istek: {specialOf(r)?.text}</span>}
      </span>
    ) },
    { key: 'attendance', header: 'Katılım', cell: r => {
      const idx = (r as ManifestRow & { passengerIndex: number }).passengerIndex;
      const st = stateOf(r.holdId, idx);
      const busy = saving === `${r.holdId}:${idx}`;
      const btn = (on: boolean) => `min-h-11 min-w-20 rounded-lg border px-3 text-sm font-semibold ${on ? 'border-primary bg-primary text-on-primary' : 'border-outline-variant text-on-surface'}`;
      if (!sheet) return '';
      if (!sheet.open) return st === 'ARRIVED' ? 'Geldi' : st === 'NO_SHOW' ? 'Gelmedi' : '-';
      return (
        <span className="inline-flex gap-2 print:hidden" data-testid="tour-attendance">
          {/* round 2 a11y: the passenger in the name, and the chosen state also as a tick (not colour only) */}
          <button type="button" className={btn(st === 'ARRIVED')} aria-pressed={st === 'ARRIVED'} disabled={busy} onClick={() => void mark(r.holdId, idx, 'ARRIVED')}
            aria-label={`${st === 'ARRIVED' ? 'Geldi ✓' : 'Geldi'}: ${r.name}`}>{st === 'ARRIVED' ? 'Geldi ✓' : 'Geldi'}</button>
          <button type="button" className={btn(st === 'NO_SHOW')} aria-pressed={st === 'NO_SHOW'} disabled={busy} onClick={() => void mark(r.holdId, idx, 'NO_SHOW')}
            aria-label={`${st === 'NO_SHOW' ? 'Gelmedi ✓' : 'Gelmedi'}: ${r.name}`}>{st === 'NO_SHOW' ? 'Gelmedi ✓' : 'Gelmedi'}</button>
        </span>
      );
    } },
    { key: 'group', header: 'Grup', cell: r => groupText(r.group, sizes) },
    { key: 'age', header: 'Yaş', numeric: true, cell: r => r.age },
    { key: 'ageGroup', header: 'Yaş grubu', cell: r => ageGroupText(r.age) },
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
    { key: 'tel', header: 'Telefon', cell: r => {
      // z3 item 2: the person's own phone; a minor is reached through the guardian, an adult without one through the buyer
      if (r.age < 18) return '';
      const c = callPhone(r);
      if (!c.phone) return '';
      return <a className="text-primary underline" href={`tel:${c.phone.replace(/[^+0-9]/g, '')}`}>{c.own ? c.phone : `${c.phone} (alıcı)`}</a>;
    } },
    { key: 'guardianCol', header: 'Veli (ad, telefon)', cell: r => r.guardian ?? '' },
    ...(nights === 0 ? [] : [{ key: 'room', header: 'Oda', cell: (r: ManifestRow) => r.group != null ? personRoomText(r, sizes.get(r.group) ?? 1) : roomText(r.singleRooms) }]),
    { key: 'phone', header: 'Alıcı', cell: r => [r.contactPhone, r.contactEmail].filter(Boolean).join(', ') },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Katılımcılar" back={staff ? { href: '/partner', label: 'Bugünün işleri' } : { href: `/partner/tour/${id}`, label: 'Tur' }}
        subtitle="Ödemesi alınmış yerler. Kimlik numaraları ekranda gizlidir, yazdırma ve CSV'de tamdır: rehber, otel ve zorunlu sigorta için kullanın, başka amaçla paylaşmayın. Kalkış günü QR Okut sayfasından müşterinin kodunu okutun."
        actions={rows && rows.length > 0 ? (
          <span className="flex flex-wrap gap-2 print:hidden">
            <Button icon="print" variant="secondary" onClick={() => window.print()}>Yazdır</Button>
            <Button icon="download" variant="secondary" onClick={() => download(rows, depId, nights !== 0)}>CSV indir</Button>
            {canShare && <Button icon="share" variant="secondary" onClick={() => void share(rows, depId, nights !== 0)}>Paylaş</Button>}
          </span>
        ) : undefined} />
      <ErrorNotice text={error} />
      {sheet && sheet.total > 0 && (
        <div className="space-y-1 print:hidden" data-testid="tour-attendance-summary">
          <p className="text-base font-semibold text-on-surface" aria-live="polite">{attendanceCountText(sheet)}</p>
          <p className="text-xs text-on-surface-variant">{sheet.open ? ATTENDANCE_NOTE : `Katılım kalkıştan 12 saat önce açılır, 12 saat sonra kapanır. ${ATTENDANCE_NOTE}`}</p>
          {markError && <p role="alert" className="text-sm text-error">{markError}</p>}
        </div>
      )}
      {rows && rows.length > 0 && (
        <label className="block max-w-sm text-sm print:hidden">
          <span className="mb-1 block font-medium text-on-surface">Ada göre ara</span>
          <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Ad veya soyad" data-testid="participant-search"
            className="min-h-11 w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 text-sm text-on-surface" />
        </label>
      )}
      <DataTable columns={columns} rows={filterByName(withPassengerIndex(rows ?? []), query)} rowKey={rowKey} loading={rows === null} caption="Katılımcılar"
        empty={<EmptyState bare icon="group" title={participantsEmptyText((rows ?? []).length > 0, query)} />} />
    </div>
  );
}
