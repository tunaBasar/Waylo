'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/lib/auth';
import { ApiError } from '@/lib/api';
import { REJECT_REASON_MIN } from '@/lib/admin-review';
import { orgLabel, orgNameMap } from '@/lib/org-names';
import { useToast } from '@/components/Toast';
import {
  adminApi, type HotelPublicationDetail, type HotelPublicationItem, type HotelStatusDecision, type PublicationReviewDecision,
} from '@/lib/admin';
import {
  PUBLICATION_STATUS_LABEL, PUBLICATION_STATUS_TONE, type PublicationRequestStatus,
} from '@/lib/partner';
import { MediaReview } from './MediaReview';
import { RequestPhotos } from './RequestPhotos';
import { Button, DataTable, EmptyState, Field, LoadingRows, PageHeader, Section, StatusChip, Toolbar, focusRing, inputClass } from '@/components/panel';
import { FilterChips } from '@/components/admin/FilterChips';
import { cn } from '@/lib/utils';
import { ACTOR_LABEL, PUBLICATION_DECISION_LABEL, labelOf } from '@/lib/admin-labels';

const TABS: Array<{ key: PublicationRequestStatus; label: string }> = [
  { key: 'SUBMITTED', label: 'İncelenecek' },
  { key: 'APPROVED', label: 'Onaylanan' },
  { key: 'REJECTED', label: 'Reddedilen' },
  { key: 'WITHDRAWN', label: 'Geri çekilen' },
];
const KIND_LABEL = { INITIAL: 'İlk yayın', CONTENT_CHANGE: 'İçerik değişikliği' } as const;
const FIELD_LABEL: Record<string, string> = {
  name: 'Otel adı', city: 'Şehir', country: 'Ülke', address: 'Adres', starRating: 'Yıldız (beyan edilen)',
  description: 'Açıklama', latitude: 'Enlem', longitude: 'Boylam',
};
const MIN_REASON = REJECT_REASON_MIN;
const fmtDate = (s: string) => new Date(s).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' });
const show = (v: unknown) => (v === null || v === undefined || v === '' ? '-' : String(v));

/** 409 responses carry a server message. A stale version needs a reload hint on top. */
function errorText(e: unknown, fallback: string): string {
  if (e instanceof ApiError && e.status === 409) {
    if (e.code === 'VERSION_CONFLICT') return 'Kayıt başka biri tarafından değiştirildi. Listeyi yenileyip tekrar deneyin.';
    return e.message || fallback;
  }
  return e instanceof Error && e.message ? e.message : fallback;
}

function Detail({ requestId, onChanged }: { requestId: string; onChanged: () => void }) {
  const toast = useToast();
  const [d, setD] = useState<HotelPublicationDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);

  const load = useCallback(async () => {
    try {
      setD((await adminApi.hotelPublication(requestId)).data);
      setError(null);
      setConflict(false);
    } catch (e) {
      setError(errorText(e, 'Detay yüklenemedi'));
    }
  }, [requestId]);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => { if (!cancelled) return load(); });
    return () => { cancelled = true; };
  }, [load]);

  async function run(action: () => Promise<unknown>, done: string) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    try {
      await action();
      toast.success(done);
      setReason('');
      onChanged();
      await load();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409 && e.code === 'VERSION_CONFLICT') setConflict(true);
      toast.error(errorText(e, 'İşlem başarısız'));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  if (error) return <p className="text-sm text-error">{error}</p>;
  if (!d) return <LoadingRows rows={1} />;

  const open = d.status === 'SUBMITTED';
  const reasonOk = reason.trim().length >= MIN_REASON;
  const decide = (decision: PublicationReviewDecision, done: string) =>
    run(() => adminApi.decideHotelPublication(d.requestId, {
      decision, reason: decision === 'REJECT' ? reason.trim() : null, expectedVersion: d.version,
    }), done);
  const setStatus = (decision: HotelStatusDecision, done: string) =>
    run(() => adminApi.setHotelPublicationStatus(d.hotelId, { decision, reason: decision === 'PUBLISH' ? null : reason.trim() }), done);
  const hs = d.hotelPublicationStatus;
  const statusActions: Array<{ decision: HotelStatusDecision; label: string; done: string; variant: 'primary' | 'secondary' | 'danger'; needsReason: boolean }> = [
    ...(hs === 'APPROVED' ? [{ decision: 'PUBLISH' as const, label: 'Yayınla', done: 'Otel yayınlandı', variant: 'primary' as const, needsReason: false }] : []),
    ...(hs === 'PUBLISHED' ? [{ decision: 'SUSPEND' as const, label: 'Askıya al', done: 'Otel askıya alındı', variant: 'danger' as const, needsReason: true }] : []),
    ...(hs === 'SUSPENDED' ? [{ decision: 'REINSTATE' as const, label: 'Yeniden aç', done: 'Otel yeniden açıldı', variant: 'secondary' as const, needsReason: true }] : []),
    ...(['DRAFT', 'REJECTED', 'APPROVED', 'SUSPENDED'].includes(hs) ? [{ decision: 'ARCHIVE' as const, label: 'Arşivle', done: 'Otel arşivlendi', variant: 'danger' as const, needsReason: true }] : []),
  ];

  const rows: Array<{ field: string; from: unknown; to: unknown }> = d.kind === 'CONTENT_CHANGE' ? d.diff : [];

  return (
    <div className="space-y-4">
      <div>
        <p className="text-xs font-semibold text-on-surface-variant mb-1">Otelin yayındaki bilgileri</p>
        <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
          {(['name', 'city', 'country', 'address', 'starRating', 'description'] as const).map(k => (
            <div key={k}><dt className="inline text-on-surface-variant">{FIELD_LABEL[k]}: </dt><dd className="inline text-on-surface">{show(d.hotel?.[k])}</dd></div>
          ))}
        </dl>
      </div>

      {d.kind === 'CONTENT_CHANGE' && (
        <div>
          <p className="text-xs font-semibold text-on-surface-variant mb-1">Değişiklikler</p>
          {rows.length === 0 ? <p className="text-sm text-outline">Fark yok</p> : (
            <table className="w-full text-sm">
              <caption className="sr-only">Değişiklikler</caption>
              <thead><tr className="text-left text-xs text-on-surface-variant"><th scope="col" className="py-1 pr-3">Alan</th><th scope="col" className="pr-3">Mevcut</th><th scope="col">Yeni</th></tr></thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.field} className="border-t border-outline-variant align-top">
                    <td className="py-1 pr-3">{FIELD_LABEL[r.field] ?? r.field}</td>
                    <td className="pr-3 text-on-surface-variant">{show(r.from)}</td>
                    <td className="text-on-surface">{show(r.to)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      <RequestPhotos media={d.media ?? []} onChanged={() => void load()} />

      {d.note && <p className="text-sm"><span className="text-on-surface-variant">Partner notu: </span>{d.note}</p>}

      <div>
        <p className="text-xs font-semibold text-on-surface-variant mb-1">Karar geçmişi</p>
        {(d.decisions ?? []).length === 0 ? <p className="text-sm text-outline">Henüz karar yok</p> : (
          <ul className="space-y-1 text-sm">
            {d.decisions.map((x, i) => (
              <li key={i}>
                <span className="font-medium">{labelOf(PUBLICATION_DECISION_LABEL, x.decision)}</span> <span className="text-outline">({labelOf(ACTOR_LABEL, x.actorRole)}, {fmtDate(x.createdAt)})</span>
                {x.reason && <span className="text-on-surface-variant">: {x.reason}</span>}
              </li>
            ))}
          </ul>
        )}
      </div>

      {conflict && (
        <p className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">
          Bu talep başka biri tarafından değiştirildi. Güncel hali için yenileyin.
          <Button variant="ghost" className="ml-2" onClick={() => void load()}>Yenile</Button>
        </p>
      )}

      {(open || statusActions.length > 0) && (
        <div className="space-y-3">
          <Field label={open ? 'Gerekçe (reddetmek için en az 5 karakter)' : 'Gerekçe (askıya alma, yeniden açma ve arşivleme için en az 5 karakter)'}>
            <textarea className={inputClass} rows={2} maxLength={1000} value={reason} onChange={e => setReason(e.target.value)} />
          </Field>
          <div className="flex flex-wrap justify-end gap-2 border-t border-outline-variant pt-3">
            {open && (
              <>
                <Button icon="check" disabled={busy} onClick={() => void decide('APPROVE', 'Talep onaylandı')} title="Otel onaylanır ama sitede görünmez. Yayına sonra bu sayfadan siz alırsınız.">Yalnız onayla</Button>
                <Button icon="publish" variant="secondary" disabled={busy} onClick={() => void decide('APPROVE_AND_PUBLISH', 'Otel yayınlandı')} title="Otel onaylanır ve hemen sitede satışa açılır.">Onayla ve yayınla</Button>
                <Button icon="close" variant="danger" disabled={busy || !reasonOk} onClick={() => void decide('REJECT', 'Talep reddedildi')}>Yayın talebini reddet</Button>
                <p className="w-full text-right text-xs text-on-surface-variant" data-testid="publication-actions-help">
                  Yalnız onayla: otel sitede görünmez, yayına sonra siz alırsınız. Onayla ve yayınla: otel hemen satışa açılır. Reddet: işletme gerekçeyi görür ve düzeltip yeniden gönderir.
                </p>
              </>
            )}
            {statusActions.map(a => (
              <Button key={a.decision} variant={a.variant} disabled={busy || (a.needsReason && !reasonOk)}
                onClick={() => void setStatus(a.decision, a.done)}>{a.label}</Button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function AdminHotelPublicationsPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const [status, setStatus] = useState<PublicationRequestStatus>('SUBMITTED');
  const [items, setItems] = useState<HotelPublicationItem[]>([]);
  const [page, setPage] = useState(0);
  const [total, setTotal] = useState(0);
  const [size, setSize] = useState(20);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [section, setSection] = useState<'requests' | 'media'>('requests');
  const [orgNames, setOrgNames] = useState<Record<string, string>>({});

  // One-time id -> name lookup; a failure just leaves the short id in place
  useEffect(() => {
    if (!isAdmin) return;
    let cancelled = false;
    void Promise.all((['PENDING', 'ACTIVE', 'SUSPENDED', 'ARCHIVED'] as const).map(s => adminApi.organizations(s).then(r => r.data ?? [], () => [])))
      .then(lists => { if (!cancelled) setOrgNames(orgNameMap(lists)); });
    return () => { cancelled = true; };
  }, [isAdmin]);

  const load = useCallback(async (s: PublicationRequestStatus, p: number) => {
    setLoading(true);
    try {
      const res = (await adminApi.hotelPublications(s, p)).data;
      setItems(res?.items ?? []);
      setTotal(res?.total ?? 0);
      setSize(res?.size || 20);
      setError(null);
    } catch (e) {
      setError(errorText(e, 'Yayın talepleri yüklenemedi'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isAdmin) return;
    let cancelled = false;
    void Promise.resolve().then(() => { if (!cancelled) return load(status, page); });
    return () => { cancelled = true; };
  }, [isAdmin, status, page, load]);

  if (!isAdmin) {
    return <EmptyState icon="lock" title="Bu sayfa yalnızca yöneticiler içindir" />;
  }

  const pages = Math.max(1, Math.ceil(total / size));
  const selectedItem = items.find(it => it.requestId === selected) ?? null;

  return (
    <div className="space-y-space-md">
      <PageHeader title="Otel Yayınları" subtitle="Partner otellerinin yayın ve içerik değişikliği taleplerini inceleyin." />
      <div role="group" aria-label="Bölüm" className="flex flex-wrap gap-2">
        <Button variant={section === 'requests' ? 'primary' : 'secondary'} aria-pressed={section === 'requests'} onClick={() => setSection('requests')}>Yayın talepleri</Button>
        <Button variant={section === 'media' ? 'primary' : 'secondary'} aria-pressed={section === 'media'} onClick={() => setSection('media')}>Fotoğraflar</Button>
      </div>
      {section === 'media' ? <MediaReview /> : (<>
      <Toolbar>
        <FilterChips label="Talep durumu" options={TABS} value={status} onChange={k => { setStatus(k); setPage(0); setSelected(null); }} />
      </Toolbar>
      {loading ? <LoadingRows /> : error ? <EmptyState icon="error" title="Yüklenemedi" description={error} />
        : (
          <div className="space-y-3">
            <DataTable<HotelPublicationItem>
              caption="Yayın talepleri"
              rows={items}
              rowKey={it => it.requestId}
              empty={<EmptyState bare icon="storefront" title="Bu durumda talep yok" />}
              columns={[
                {
                  key: 'hotel', header: 'Otel', primary: true,
                  cell: it => (
                    <button type="button" aria-expanded={selected === it.requestId} aria-controls="publication-detail"
                      onClick={() => setSelected(selected === it.requestId ? null : it.requestId)}
                      className={cn('-mx-2 block min-h-11 rounded-lg px-2 py-1 text-left transition-colors hover:bg-surface-container-low active:bg-surface-container', selected === it.requestId && 'bg-primary-container/60', focusRing)}>
                      <span className="block font-semibold text-primary">{it.hotelName}</span>
                      <span className="block text-xs font-normal text-on-surface-variant">İşletme: <span title={it.organizationId}>{orgLabel(orgNames, it.organizationId)}</span></span>
                    </button>
                  ),
                },
                {
                  key: 'kind', header: 'Talep',
                  cell: it => <span className="text-xs">{KIND_LABEL[it.kind]} &middot; {fmtDate(it.submittedAt)}{(it.mediaCount ?? 0) > 0 && <> &middot; {it.mediaCount} fotoğraf</>}</span>,
                },
                {
                  key: 'status', header: 'Durum',
                  cell: it => (
                    <span className="inline-flex flex-wrap justify-end gap-1.5 md:justify-start">
                      <StatusChip tone={PUBLICATION_STATUS_TONE[it.hotelPublicationStatus]}>{PUBLICATION_STATUS_LABEL[it.hotelPublicationStatus]}</StatusChip>
                      <StatusChip tone="neutral" icon="description">{TABS.find(t => t.key === it.status)?.label ?? it.status}</StatusChip>
                    </span>
                  ),
                },
              ]}
            />
            {pages > 1 && (
              <div className="flex items-center justify-between gap-3">
                <Button variant="secondary" disabled={page === 0} onClick={() => setPage(p => p - 1)}>Önceki</Button>
                <span className="text-xs text-on-surface-variant tabular-nums">{page + 1} / {pages}</span>
                <Button variant="secondary" disabled={page + 1 >= pages} onClick={() => setPage(p => p + 1)}>Sonraki</Button>
              </div>
            )}
            {selectedItem && (
              <Section id="publication-detail" title={`Talep detayı: ${selectedItem.hotelName}`}
                actions={<Button variant="ghost" icon="close" onClick={() => setSelected(null)}>Kapat</Button>}>
                <Detail key={selectedItem.requestId} requestId={selectedItem.requestId} onChanged={() => void load(status, page)} />
              </Section>
            )}
          </div>
        )}
      </>)}
    </div>
  );
}