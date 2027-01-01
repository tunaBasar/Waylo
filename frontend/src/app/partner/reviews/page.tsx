'use client';

import { useCallback, useEffect, useState } from 'react';
import { usePartner } from '@/lib/partner-context';
import { partnerErrorMessage } from '@/lib/partner';
import { reviewApi, type HotelReview, type HotelReviewPage } from '@/lib/reviews';
import { Button, Card, EmptyState, Field, LoadingRows, PageHeader, StatusChip, inputClass } from '@/components/partner/ui';

const PAGE_SIZE = 20;

function ReviewRow({ review, orgId, onSaved }: { review: HotelReview; orgId: string; onSaved: () => void }) {
  const [text, setText] = useState(review.partnerResponse ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await reviewApi.respond(orgId, review.id, text.trim());
      onSaved();
    } catch (e) {
      setError(partnerErrorMessage(e, 'Yanıt kaydedilemedi'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="space-y-3 p-4 lg:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm">
          <span aria-hidden="true" className="text-warning">{'★'.repeat(review.score)}</span>
          <span aria-hidden="true" className="text-outline">{'★'.repeat(5 - review.score)}</span>
          <span className="sr-only">5 üzerinden {review.score} puan</span>
        </p>
        <div className="flex items-center gap-2">
          <span className="text-xs tabular-nums text-on-surface-variant">{new Date(review.createdAt).toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul' })}</span>
          <StatusChip tone={review.status === 'PUBLISHED' ? 'success' : 'error'}>{review.status === 'PUBLISHED' ? 'Yayında' : 'Gizli'}</StatusChip>
        </div>
      </div>
      {review.text && <p className="text-sm text-on-surface">{review.text}</p>}
      <Field label="İşletme yanıtı">
        <textarea className={inputClass} rows={2} maxLength={2000} value={text} onChange={e => setText(e.target.value)} placeholder="İşletme yanıtı" />
      </Field>
      <div className="flex flex-wrap items-center gap-3 border-t border-outline-variant pt-3">
        <Button disabled={busy || !text.trim()} onClick={() => void save()}>{review.partnerResponse ? 'Yanıtı güncelle' : 'Yanıtla'}</Button>
        {review.respondedAt && <span className="text-xs text-on-surface-variant">Yanıt: {new Date(review.respondedAt).toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul' })}</span>}
      </div>
      {error && <p className="text-xs text-error">{error}</p>}
    </Card>
  );
}

export default function PartnerReviewsPage() {
  const { organizationId, loading: workspaceLoading } = usePartner();
  const [page, setPage] = useState(0);
  const [data, setData] = useState<HotelReviewPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    if (!organizationId) return;
    reviewApi.partnerList(organizationId, page, PAGE_SIZE)
      .then(r => { setData(r.data); setError(null); })
      .catch(e => setError(partnerErrorMessage(e, 'Değerlendirmeler yüklenemedi')))
      .finally(() => setLoading(false));
  }, [organizationId, page]);

  useEffect(() => { load(); }, [load]);

  if (workspaceLoading || loading) return <LoadingRows />;
  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  return (
    <div className="space-y-space-lg">
      <PageHeader title="Değerlendirmeler" subtitle="Konaklayan misafirlerin doğrulanmış yorumları. Puan değiştirilemez, yalnızca yanıtlanabilir." />
      {error && <p role="alert" className="rounded-xl bg-error-container p-3 text-sm text-on-error-container">{error}</p>}
      {data && data.items.length === 0 && !error && (
        <EmptyState icon="reviews" title="Henüz değerlendirme yok" />
      )}
      <div className="space-y-3">
        {data?.items.map(r => organizationId && <ReviewRow key={r.id} review={r} orgId={organizationId} onSaved={load} />)}
      </div>
      {data && totalPages > 1 && (
        <div className="flex items-center justify-between gap-2 text-sm">
          <Button variant="secondary" disabled={page === 0} onClick={() => setPage(p => p - 1)}>Önceki</Button>
          <span className="tabular-nums text-on-surface-variant">{page + 1} / {totalPages}</span>
          <Button variant="secondary" disabled={page + 1 >= totalPages} onClick={() => setPage(p => p + 1)}>Sonraki</Button>
        </div>
      )}
    </div>
  );
}
