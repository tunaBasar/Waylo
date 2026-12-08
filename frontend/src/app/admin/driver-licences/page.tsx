'use client';

import { useCallback, useEffect, useState } from 'react';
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
  if (!url) return <div className="h-40 rounded-lg bg-surface-container animate-pulse" />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt={label} className="w-full max-h-64 object-contain rounded-lg bg-surface-container" />;
}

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
      <div className="flex items-center gap-space-xs">
        <h2 className="text-xl font-semibold text-on-surface tracking-tight">Ehliyet Onayları</h2>
        <span className="bg-warning-container text-on-warning-container text-xs font-semibold px-2.5 py-0.5 rounded-full">{pending} bekleyen</span>
      </div>
      {error && <p className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container" role="alert">{error}</p>}
      {loading ? (
        <div className="bg-surface-container-lowest rounded-xl shadow-sm p-4 animate-pulse h-24" />
      ) : items.length === 0 ? (
        <div className="text-center py-12">
          <span aria-hidden="true" className="material-symbols-outlined text-outline text-5xl mb-3 block">badge</span>
          <p className="text-on-surface-variant text-sm">Yüklenmiş ehliyet yok.</p>
        </div>
      ) : (
        <div className="space-y-space-sm">
          {items.map(l => (
            <div key={l.id} className="bg-surface-container-lowest rounded-xl shadow-sm p-4 space-y-3">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-sm font-bold text-on-surface">{l.fullName}</p>
                  <p className="text-[10px] text-on-surface-variant">Kullanıcı: {l.userId}</p>
                </div>
                <span className="text-[10px] font-bold uppercase px-2.5 py-1 rounded-full bg-surface-container text-on-surface">{statusLabel(l.status)}</span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs text-on-surface-variant">
                <p>Sınıf: <span className="text-on-surface">{l.licenceClass}</span></p>
                <p>Doğum: <span className="text-on-surface">{fmt(l.birthDate)}</span></p>
                <p>Veriliş: <span className="text-on-surface">{fmt(l.issueDate)}</span></p>
                <p>Geçerlilik: <span className="text-on-surface">{fmt(l.expiryDate)}</span></p>
                <p>Yüklenme: <span className="text-on-surface">{new Date(l.createdAt).toLocaleString('tr-TR')}</span></p>
              </div>
              {l.status === 'REJECTED' && l.rejectReason && <p className="text-xs text-error">Red nedeni: {l.rejectReason}</p>}
              <div className="grid grid-cols-2 gap-2">
                <LicenceImage id={l.id} side="front" label="On yüz" />
                <LicenceImage id={l.id} side="back" label="Arka yüz" />
              </div>
              {l.status === 'PENDING' && (
                <div className="flex flex-wrap items-center gap-2">
                  <button onClick={() => approve(l.id)} className="rounded-lg bg-success px-3 py-1.5 text-xs font-medium text-on-success">Onayla</button>
                  {rejecting === l.id ? (
                    <>
                      <input type="text" value={reasons[l.id] ?? ''} maxLength={500} autoFocus aria-label="Red nedeni"
                        onChange={e => setReasons(p => ({ ...p, [l.id]: e.target.value }))}
                        placeholder="Red nedeni (en az 3 karakter)"
                        className="rounded-lg bg-surface-container px-3 py-1.5 text-xs text-on-surface w-64" />
                      <button onClick={() => reject(l.id)} className="rounded-lg bg-error-container px-3 py-1.5 text-xs font-medium text-on-error-container">Reddi onayla</button>
                    </>
                  ) : (
                    <button onClick={() => setRejecting(l.id)} className="rounded-lg bg-error-container px-3 py-1.5 text-xs font-medium text-on-error-container">Reddet</button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}