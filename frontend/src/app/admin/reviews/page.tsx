'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button, DataTable, EmptyState, Field, LoadingRows, PageHeader, StatusChip, Toolbar, inputClass } from '@/components/panel';
import { useSingleFlight } from '@/lib/use-single-flight';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { reviewApi, type HotelReview, type HotelReviewPage } from '@/lib/reviews';

const PAGE_SIZE = 20;

/** Reason field and publish/hide button of one review (its own state per row). */
function Moderate({ review, onDone }: { review: HotelReview; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const flight = useSingleFlight();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const target = review.status === 'PUBLISHED' ? 'HIDDEN' : 'PUBLISHED';

  const run = () => flight(`review-moderate:${review.id}`, async () => {
    setBusy(true);
    setError(null);
    try {
      await reviewApi.moderate(review.id, target, reason.trim());
      setReason('');
      onDone();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'İşlem başarısız');
    } finally {
      setBusy(false);
    }
  });

  return (
    <div className="flex w-full flex-col gap-1 md:w-auto md:items-end">
      <div className="flex w-full flex-wrap items-center gap-2 md:flex-nowrap">
        <input value={reason} maxLength={500} onChange={e => setReason(e.target.value)} placeholder="Gerekçe (zorunlu)"
          aria-label="Moderasyon gerekçesi" className={`${inputClass} min-w-[12rem] flex-1`} />
        <Button type="button" variant={target === 'HIDDEN' ? 'secondary' : 'primary'} disabled={busy || !reason.trim()} onClick={() => void run()}>
          {target === 'HIDDEN' ? 'Gizle' : 'Yayınla'}
        </Button>
      </div>
      {error && <p className="text-xs text-error">{error}</p>}
    </div>
  );
}

export default function AdminReviewsPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(0);
  const [data, setData] = useState<HotelReviewPage | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!isAdmin) return;
    reviewApi.adminList(status, page, PAGE_SIZE)
      .then(r => { setData(r.data); setError(null); })
      .catch(e => setError(e instanceof ApiError ? e.message : 'Değerlendirmeler yüklenemedi'));
  }, [isAdmin, status, page]);

  useEffect(() => { load(); }, [load]);

  if (!isAdmin) return <p className="py-12 text-center text-sm text-on-surface-variant">Bu sayfa yalnızca yöneticiler içindir</p>;
  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  return (
    <div className="space-y-space-md">
      <PageHeader title="Otel Değerlendirmeleri" />
      <Toolbar>
        <Field label="Durum">
          <select value={status} onChange={e => { setStatus(e.target.value); setPage(0); }} className={inputClass}>
            <option value="">Hepsi</option>
            <option value="PUBLISHED">Yayında</option>
            <option value="HIDDEN">Gizli</option>
          </select>
        </Field>
      </Toolbar>
      {error && <p role="alert" className="rounded-xl bg-error-container p-3 text-sm text-on-error-container">{error}</p>}
      {!data && !error ? <LoadingRows /> : data && (
        <DataTable<HotelReview>
          caption="Otel değerlendirmeleri"
          rows={data.items}
          rowKey={r => r.id}
          empty={<EmptyState bare icon="reviews" title="Değerlendirme bulunamadı" />}
          columns={[
            {
              key: 'review', header: 'Değerlendirme', primary: true,
              cell: r => (
                <span className="block max-w-xl space-y-1 font-normal">
                  <span className="block text-sm text-warning" role="img" aria-label={`5 üzerinden ${r.score} puan`}>
                    {'★'.repeat(r.score)}<span className="text-outline">{'★'.repeat(5 - r.score)}</span>
                  </span>
                  {r.text && <span className="block text-sm text-on-surface">{r.text}</span>}
                  {r.partnerResponse && <span className="block text-xs text-on-surface-variant">İşletme yanıtı: {r.partnerResponse}</span>}
                  {r.moderationReason && <span className="block text-xs text-on-surface-variant">Son moderasyon gerekçesi: {r.moderationReason}</span>}
                </span>
              ),
            },
            {
              key: 'status', header: 'Durum',
              cell: r => r.status === 'PUBLISHED'
                ? <StatusChip tone="success">Yayında</StatusChip>
                : <StatusChip tone="error" icon="visibility_off">Gizli</StatusChip>,
            },
          ]}
          actions={r => <Moderate review={r} onDone={load} />}
          actionsHeader="Moderasyon"
        />
      )}
      {data && totalPages > 1 && (
        <div className="flex items-center justify-between gap-2 text-sm">
          <Button variant="secondary" disabled={page === 0} onClick={() => setPage(p => p - 1)}>Önceki</Button>
          <span className="text-xs text-on-surface-variant tabular-nums">{page + 1} / {totalPages}</span>
          <Button variant="secondary" disabled={page + 1 >= totalPages} onClick={() => setPage(p => p + 1)}>Sonraki</Button>
        </div>
      )}
    </div>
  );
}
