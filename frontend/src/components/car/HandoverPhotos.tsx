'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ApiError } from '@/lib/api';
import { MAX_PICKUP_PHOTOS, OBJECTION_TOPIC, returnErrorText } from '@/lib/car-return';
import { supportApi, type SupportCase } from '@/lib/support';
import { trT, type TFn } from '@/lib/i18n';
import { usePhotoUrls } from '@/components/car/ReturnRecordView';

/** Car return lane 2 A: a photo grid with a title ("Teslimde" or "Dönüşte"), read only. Nothing without photos. */
export function PhotoGrid({ title, ids, loadPhoto, t = trT }: {
  title: string; ids: string[]; loadPhoto: (id: string) => Promise<Blob>; t?: TFn;
}) {
  const urls = usePhotoUrls(ids, loadPhoto);
  if (ids.length === 0) return null;
  return (
    <div className="space-y-1">
      <p className="text-sm font-semibold text-on-surface">{title}</p>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label={title}>
        {ids.map((id, i) => (
          <li key={id}>
            {urls[id] ? (
              <a href={urls[id]} target="_blank" rel="noreferrer" className="block min-h-11 overflow-hidden rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={urls[id]} alt={`${title} ${t('fotoğraf')} ${i + 1}`} className="aspect-square w-full object-cover" />
              </a>
            ) : (
              <div className="aspect-square w-full rounded-xl bg-surface-container" aria-label={`${title} ${t('fotoğraf')} ${i + 1}`} />
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Car return lane 2 A: the company adds up to 8 optional photos at the handover (same storage, size rules and GPS
 * stripping as the return photos). The renter sees them as "Teslimde" next to the return photos.
 */
export function PickupPhotosCard({ ids, upload, loadPhoto, closed }: {
  ids: string[];
  upload: (file: File) => Promise<{ id: string }>;
  loadPhoto: (id: string) => Promise<Blob>;
  /** The return is recorded: no more handover photos. */
  closed?: boolean;
}) {
  const [list, setList] = useState(ids);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    setError(null);
    try {
      for (const file of Array.from(files).slice(0, MAX_PICKUP_PHOTOS - list.length)) {
        const p = await upload(file);
        setList(l => [...l, p.id]);
      }
    } catch (err) {
      setError(err instanceof ApiError && err.status === 415 ? 'Yalnızca JPEG veya PNG fotoğraf yükleyebilirsiniz.'
        : err instanceof ApiError && err.status === 413 ? 'Fotoğraf en fazla 10 MB olabilir.'
          : err instanceof ApiError ? (returnErrorText(err.code) ?? 'Fotoğraf yüklenemedi. Yeniden deneyin.') : 'Fotoğraf yüklenemedi. Yeniden deneyin.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-2" data-testid="pickup-photos">
      <PhotoGrid title="Teslimde" ids={list} loadPhoto={loadPhoto} />
      {!closed && (
        <>
          <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-2xl border border-outline-variant px-3 text-sm font-semibold text-primary hover:bg-surface-container-low active:bg-surface-container focus-within:outline focus-within:outline-2 focus-within:outline-primary">
            <span aria-hidden="true" className="material-symbols-outlined">photo_camera</span>
            {busy ? 'Yükleniyor...' : `Teslim fotoğrafı ekle (${list.length}/${MAX_PICKUP_PHOTOS})`}
            <input type="file" accept="image/jpeg,image/png" capture="environment" multiple className="sr-only"
              disabled={busy || list.length >= MAX_PICKUP_PHOTOS} onChange={e => { void onFiles(e.target.files); e.target.value = ''; }} />
          </label>
          <p className="text-xs text-on-surface-variant">İsteğe bağlı. Aracın teslimdeki hâlini gösterir, müşteri dönüş fotoğraflarının yanında görür.</p>
        </>
      )}
      {error && <p role="alert" className="text-sm text-error">{error}</p>}
    </div>
  );
}

/** Car return lane 2 B: the customer objected to the return record: "Müşteri itiraz etti" with the support case. */
export function ReturnDisputeNote({ organizationId, orderId }: { organizationId: string; orderId: string | null | undefined }) {
  const [cases, setCases] = useState<SupportCase[]>([]);
  useEffect(() => {
    if (!orderId) return;
    let alive = true;
    supportApi.partnerList(organizationId)
      .then(r => { if (alive) setCases((r.data ?? []).filter(c => c.orderId === orderId && c.subject === OBJECTION_TOPIC)); })
      .catch(() => { /* without the right to read cases the note stays away */ });
    return () => { alive = false; };
  }, [organizationId, orderId]);
  if (cases.length === 0) return null;
  const open = cases.find(c => c.status !== 'CLOSED') ?? cases[0];
  return (
    <p role="note" className="rounded-xl bg-error-container p-3 text-sm text-on-error-container" data-testid="return-dispute">
      <span className="font-semibold">Müşteri itiraz etti.</span>{' '}
      {open.status === 'CLOSED' ? 'Talep kapatıldı.' : 'Destek talebine yanıt verebilirsiniz.'}{' '}
      <Link href={`/partner/support?case=${encodeURIComponent(open.id)}`} className="inline-flex min-h-11 items-center font-semibold underline">
        Talebi açın
      </Link>
    </p>
  );
}
