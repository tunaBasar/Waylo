'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button, DataTable, EmptyState, LoadingRows, PageHeader, StatusChip, focusRing, type Tone } from '@/components/panel';
import { DocumentPreviewDialog, ReasonDialog } from '@/components/admin/ReviewDialogs';
import { useUsers, userLabel } from '@/components/admin/useUsers';
import { decisionLine } from '@/lib/admin-review';
import { useAuth } from '@/lib/auth';
import { useSingleFlight } from '@/lib/use-single-flight';
import { driverLicenceApi, sortLicencesForAdmin, statusLabel, type AdminDriverLicence } from '@/lib/licence';

function fmt(iso: string | null) {
  if (!iso) return '-';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return y && m && d ? `${d}.${m}.${y}` : iso;
}

/** Fetches one licence image with the bearer token and shows it through an object URL. A click opens it large (5.5). */
function LicenceImage({ id, side, label, onOpen }: { id: string; side: 'front' | 'back'; label: string; onOpen: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    let objectUrl: string | null = null;
    driverLicenceApi.adminFile(id, side)
      .then(blob => { if (!alive) return; objectUrl = URL.createObjectURL(blob); setUrl(objectUrl); })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [id, side]);
  if (failed) return <p className="text-xs text-error">{label} yüklenemedi.</p>;
  if (!url) return <div aria-hidden="true" className="h-24 w-36 rounded-lg bg-surface-container animate-pulse motion-reduce:animate-none" />;
  return (
    <button type="button" onClick={onOpen} aria-label={`${label} büyüt`} className={`rounded-lg ${focusRing}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- blob URL of a private file */}
      <img src={url} alt={label} className="h-24 w-36 cursor-zoom-in rounded-lg border border-outline-variant bg-surface-container object-contain" />
    </button>
  );
}

const LICENCE_TONE: Record<string, Tone> = { PENDING: 'warning', APPROVED: 'success', REJECTED: 'error' };

export default function DriverLicencesPage() {
  const { user } = useAuth();
  const flight = useSingleFlight();
  const isAdmin = user?.role === 'ADMIN';
  const [items, setItems] = useState<AdminDriverLicence[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [rejectFor, setRejectFor] = useState<{ licence: AdminDriverLicence; revoke: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<{ title: string; load: () => Promise<Blob> } | null>(null);
  const users = useUsers(items.flatMap(l => [l.userId, l.reviewedBy]));

  const load = useCallback(() => {
    driverLicenceApi.adminList()
      .then(res => setItems(sortLicencesForAdmin(res.data ?? [])))
      .catch(() => setError('Ehliyetler yüklenemedi.'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { if (isAdmin) load(); }, [isAdmin, load]);

  async function approve(id: string) {
    await flight(`licence-approve:${id}`, async () => {
      setError('');
      try { await driverLicenceApi.approve(id); load(); }
      catch (e) { setError(e instanceof Error ? e.message : 'Ehliyet onaylanamadı.'); }
    });
  }

  async function reject(id: string, reason: string) {
    await flight(`licence-reject:${id}`, async () => {
      setError(''); setBusy(true);
      try { await driverLicenceApi.reject(id, reason); setRejectFor(null); load(); }
      catch (e) { setError(e instanceof Error ? e.message : 'Ehliyet reddedilemedi.'); }
      finally { setBusy(false); }
    });
  }

  function open(l: AdminDriverLicence, side: 'front' | 'back') {
    setPreview({ title: `${l.fullName}, ${side === 'front' ? 'ön yüz' : 'arka yüz'}`, load: () => driverLicenceApi.adminFile(l.id, side) });
  }

  if (!isAdmin) {
    return (
      <div className="text-center py-12">
        <span aria-hidden="true" className="material-symbols-outlined text-outline text-5xl mb-3 block">lock</span>
        <p className="text-on-surface-variant text-sm">Bu sayfa yalnızca yöneticiler içindir</p>
      </div>
    );
  }

  const pending = items.filter(i => i.status === 'PENDING').length;

  return (
    <div className="space-y-space-md">
      <PageHeader title="Ehliyet Onayları" actions={<span className="bg-warning-container text-on-warning-container text-xs font-semibold px-2.5 py-0.5 rounded-full tabular-nums">{pending} bekleyen</span>} />
      {error && <p className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container" role="alert">{error}</p>}
      {loading ? (
        <LoadingRows />
      ) : (
        <DataTable<AdminDriverLicence>
          caption="Ehliyetler"
          rows={items}
          rowKey={l => l.id}
          empty={<EmptyState bare icon="badge" title="Yüklenmiş ehliyet yok." />}
          columns={[
            {
              key: 'name', header: 'Sürücü', primary: true,
              cell: l => (
                <span className="block">
                  <span className="block font-semibold">{l.fullName}</span>
                  <span className="block break-all text-xs font-normal text-on-surface-variant">Hesap: {users[l.userId]?.email ?? '-'}</span>
                </span>
              ),
            },
            {
              key: 'details', header: 'Ehliyet',
              cell: l => (
                <span className="block space-y-0.5 text-xs text-on-surface-variant">
                  <span className="block">Sınıf: <span className="text-on-surface">{l.licenceClass}</span> · Doğum: <span className="text-on-surface">{fmt(l.birthDate)}</span></span>
                  <span className="block">Veriliş: <span className="text-on-surface">{fmt(l.issueDate)}</span> · Geçerlilik: <span className="text-on-surface">{fmt(l.expiryDate)}</span></span>
                  <span className="block">Yüklenme: <span className="text-on-surface">{new Date(l.createdAt).toLocaleString('tr-TR')}</span></span>
                  {l.status === 'REJECTED' && l.rejectReason && <span className="block text-error">Red nedeni: {l.rejectReason}</span>}
                  {(() => {
                    const line = decisionLine(l.status, l.reviewedAt, userLabel(users, l.reviewedBy));
                    return line ? <span className="block text-on-surface">{line}</span> : null;
                  })()}
                </span>
              ),
            },
            {
              key: 'images', header: 'Görseller',
              cell: l => (
                <span className="flex flex-wrap justify-end gap-2 md:justify-start">
                  <LicenceImage id={l.id} side="front" label="Ön yüz" onOpen={() => open(l, 'front')} />
                  <LicenceImage id={l.id} side="back" label="Arka yüz" onOpen={() => open(l, 'back')} />
                </span>
              ),
            },
            { key: 'status', header: 'Durum', cell: l => <StatusChip tone={LICENCE_TONE[l.status] ?? 'neutral'}>{statusLabel(l.status)}</StatusChip> },
          ]}
          actions={l => l.status === 'PENDING' ? (
            <div className="flex w-full flex-wrap gap-2 md:w-auto md:justify-end">
              <Button icon="check" onClick={() => approve(l.id)}>Onayla</Button>
              <Button variant="danger" icon="close" onClick={() => setRejectFor({ licence: l, revoke: false })}>Reddet</Button>
            </div>
          ) : l.status === 'APPROVED' ? (
            <div className="flex w-full flex-wrap gap-2 md:w-auto md:justify-end">
              <Button variant="secondary" icon="undo" onClick={() => setRejectFor({ licence: l, revoke: true })}>Onayı geri al</Button>
            </div>
          ) : null}
        />
      )}
      {rejectFor && (
        <ReasonDialog
          title={rejectFor.revoke ? 'Onayı geri al' : 'Ehliyeti reddet'}
          text={rejectFor.revoke
            ? 'Ehliyet reddedilmiş sayılır. Sürücü yeni kiralama yapamaz, mevcut kiralamaları sürer.'
            : undefined}
          confirmLabel={rejectFor.revoke ? 'Onayı geri al' : 'Reddi gönder'}
          busy={busy}
          min={3}
          onClose={() => setRejectFor(null)}
          onConfirm={reason => void reject(rejectFor.licence.id, reason)}
        />
      )}
      {preview && <DocumentPreviewDialog title={preview.title} fileName="ehliyet.jpg" load={preview.load} onClose={() => setPreview(null)} />}
    </div>
  );
}
