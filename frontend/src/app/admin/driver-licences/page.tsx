'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button, DataTable, EmptyState, LoadingRows, PageHeader, StatusChip, inputClass, type Tone } from '@/components/panel';
import { useAuth } from '@/lib/auth';
import { useSingleFlight } from '@/lib/use-single-flight';
import { driverLicenceApi, sortLicencesForAdmin, statusLabel, type AdminDriverLicence } from '@/lib/licence';

function fmt(iso: string | null) {
  if (!iso) return '-';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return y && m && d ? `${d}.${m}.${y}` : iso;
}

/** Fetches one licence image with the bearer token and shows it through an object URL. */
function LicenceImage({ id, side, label }: { id: string; side: 'front' | 'back'; label: string }) {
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
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt={label} className="h-24 w-36 rounded-lg border border-outline-variant bg-surface-container object-contain" />;
}

const LICENCE_TONE: Record<string, Tone> = { PENDING: 'warning', APPROVED: 'success', REJECTED: 'error' };

export default function DriverLicencesPage() {
  const { user } = useAuth();
  const flight = useSingleFlight();
  const isAdmin = user?.role === 'ADMIN';
  const [items, setItems] = useState<AdminDriverLicence[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [reasons, setReasons] = useState<Record<string, string>>({});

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

  async function reject(id: string) {
    const reason = (reasons[id] ?? '').trim();
    if (reason.length < 3 || reason.length > 500) { setError('Red nedeni 3 ile 500 karakter arasında olmalı.'); return; }
    await flight(`licence-reject:${id}`, async () => {
      setError('');
      try { await driverLicenceApi.reject(id, reason); setRejecting(null); load(); }
      catch (e) { setError(e instanceof Error ? e.message : 'Ehliyet reddedilemedi.'); }
    });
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
                  <span className="block break-all text-xs font-normal text-on-surface-variant">Kullanıcı: {l.userId}</span>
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
                </span>
              ),
            },
            {
              key: 'images', header: 'Görseller',
              cell: l => (
                <span className="flex flex-wrap justify-end gap-2 md:justify-start">
                  <LicenceImage id={l.id} side="front" label="On yüz" />
                  <LicenceImage id={l.id} side="back" label="Arka yüz" />
                </span>
              ),
            },
            { key: 'status', header: 'Durum', cell: l => <StatusChip tone={LICENCE_TONE[l.status] ?? 'neutral'}>{statusLabel(l.status)}</StatusChip> },
          ]}
          actions={l => l.status === 'PENDING' ? (
            <div className="flex w-full flex-wrap gap-2 md:w-auto md:justify-end">
              <Button onClick={() => approve(l.id)}>Onayla</Button>
              {rejecting === l.id ? (
                <>
                  <input type="text" value={reasons[l.id] ?? ''} maxLength={500} autoFocus aria-label="Red nedeni"
                    onChange={e => setReasons(p => ({ ...p, [l.id]: e.target.value }))}
                    placeholder="Red nedeni (en az 3 karakter)"
                    className={`${inputClass} min-w-[14rem] flex-1`} />
                  <Button variant="danger" onClick={() => reject(l.id)}>Reddi onayla</Button>
                </>
              ) : (
                <Button variant="secondary" onClick={() => setRejecting(l.id)}>Reddet</Button>
              )}
            </div>
          ) : null}
        />
      )}
    </div>
  );
}
