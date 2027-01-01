'use client';

/**
 * REFERENCE PAGE for the partner panel. Other /partner pages follow this exact pattern:
 *  - read the selected organization/hotel from usePartner(), never fetch it again
 *  - call the backend only through partnerApi (src/lib/partner.ts)
 *  - compose UI from components/partner/ui.tsx
 *  - show loading, empty and error states; report results with useToast()
 *  - keep form state local, validate before submit, disable the button while saving
 *  - guard submits with a ref (inFlight): `saving` state only applies after a re-render, so a
 *    fast double click would otherwise send the request twice and create duplicates
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useToast } from '@/components/Toast';
import { usePartner } from '@/lib/partner-context';
import {
  partnerApi, ORGANIZATION_STATUS_LABEL, ROLE_LABEL, PUBLICATION_STATUS_LABEL, PUBLICATION_STATUS_TONE, REVISION_STATUS_LABEL,
  canManageHotel, submitBlockReason, contentDiff, isErrorCode, hotelMediaApi, pendingPhotoIds, publicationMediaErrorMessage, MAX_REQUEST_MEDIA,
  pendingOrganizationHint,
  type HotelRequest, type OrganizationStatus, type PartnerHotel,
  type PublicationRequestSummary, type HotelContentView, type HotelContent, type HotelMediaItem,
} from '@/lib/partner';
import Link from 'next/link';
import { useAuth } from '@/lib/auth';
import { HotelPhotosPanel } from './HotelPhotosPanel';
import { WIZARD_PATH } from '@/lib/org-application';
import { DOCUMENTS_MISSING_MESSAGE, hotelDocumentsApi, isDocumentsMissing } from '@/lib/hotel-documents';
import { readinessLines } from '@/lib/publication-readiness';
import { Button, Card, EmptyState, Field, LoadingRows, PageHeader, StatusPill, inputClass, focusRing } from '@/components/partner/ui';
import { CoverBand } from '@/components/panel';
import { creditText, pickHotelCover } from '@/lib/hotel-media';
import { PACKAGE_PARTNER_EMPTY_TEXT, PACKAGE_SHELF_TITLE, curatedPackagePaths, type ManagedCuratedPackage } from '@/lib/curated-packages';
import { ApiError, api } from '@/lib/api';
import { HOTEL_INCOMPLETE_MESSAGE, MISSING_LABEL, publicationMissing } from '@/lib/publication-missing';
import { publicationRequirements, submitLabel } from '@/lib/publication-requirements';
import { canViewCompanyMoney, canViewFinance, isHotelStaffOnly } from '@/lib/partner-permissions';
import { labelOf, PUBLICATION_REQUEST_STATUS_LABEL } from '@/lib/panel-labels';
import { BankReviewNote, WaitingOnYou, useWaitingOnYou } from '@/components/partner/WaitingOnYou';
import { organizationStatusText } from '@/lib/waiting-on-you';
import { isOrgStaff } from '@/lib/business-staff';
import { StaffHome } from '@/components/partner/StaffHome';
import { HotelArrivals } from '@/components/partner/HotelArrivals';
import { HotelArrivalFields } from '@/components/partner/HotelArrivalFields';
import { OpenRequestsLine } from '@/components/partner/OpenGuestRequests';
import { STAR_OPTIONS } from '@/lib/org-application';
import { HotelOutlookPanel } from '@/components/partner/HotelOutlookPanel';
import { firstProblem } from '@/lib/form-gate';

/** The media list is per hotel; the cover bands share a limiter so at most 2 requests are in flight. */
const COVER_LIMIT = 2;
let coverActive = 0;
const coverQueue: Array<() => void> = [];
async function limitedCover<T>(task: () => Promise<T>): Promise<T> {
  if (coverActive >= COVER_LIMIT) await new Promise<void>(res => { coverQueue.push(res); });
  else coverActive += 1;
  try { return await task(); } finally {
    const next = coverQueue.shift();
    if (next) next(); else coverActive -= 1; // a waiter inherits the slot
  }
}

/** The hotel's own approved cover (bearer-protected bytes, so fetched as a blob); plain teal band without one. */
function HotelCardCover({ hotel }: { hotel: PartnerHotel }) {
  const [cover, setCover] = useState<{ src: string; credit: string | null; alt: string } | null>(null);
  useEffect(() => {
    let cancelled = false;
    let url: string | null = null;
    void limitedCover(() => hotelMediaApi.list(hotel.id))
      .then(r => {
        const pick = pickHotelCover(r.data ?? []);
        if (!pick) return;
        return hotelMediaApi.file(hotel.id, pick.id).then(b => {
          if (cancelled) return;
          url = URL.createObjectURL(b);
          setCover({ src: url, credit: creditText(pick.rightsNote), alt: pick.caption || `${hotel.name} fotoğrafı` });
        });
      })
      .catch(() => { /* no readable photo: plain band */ });
    return () => { cancelled = true; if (url) URL.revokeObjectURL(url); };
  }, [hotel.id, hotel.name]);
  return <CoverBand src={cover?.src} alt={cover?.alt ?? ''} credit={cover?.credit} />;
}

const STATUS_TONE: Record<OrganizationStatus, 'success' | 'warning' | 'error' | 'neutral'> = {
  ACTIVE: 'success',
  PENDING: 'warning',
  SUSPENDED: 'error',
  ARCHIVED: 'neutral',
};

const EMPTY_HOTEL = { name: '', city: '', country: '', address: '', starRating: 0, description: '' };

function NewHotelForm({ organizationId, onDone }: { organizationId: string; onDone: () => void }) {
  const toast = useToast();
  const { reload } = usePartner();
  const [form, setForm] = useState(EMPTY_HOTEL);
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);
  const set = (k: keyof typeof EMPTY_HOTEL) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm(f => ({ ...f, [k]: k === 'starRating' ? Number(e.target.value) : e.target.value }));
  const valid = form.name.trim() && form.city.trim() && form.country.trim() && form.address.trim();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid || inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    const body: HotelRequest = {
      name: form.name.trim(),
      city: form.city.trim(),
      country: form.country.trim(),
      address: form.address.trim(),
      starRating: form.starRating,
      description: form.description.trim() || null,
      organizationId,
    };
    try {
      const res = await partnerApi.createHotel(body);
      toast.success('Otel taslak olarak kaydedildi. "Siteye koy" ile gönderip Waylo onaylayana kadar müşterilere görünmez.');
      await reload({ organizationId, hotelId: res.data.id });
      onDone();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Otel eklenemedi');
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return (
    <Card className="p-4">
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        <Field label="Otel adı"><input className={inputClass} value={form.name} onChange={set('name')} autoFocus /></Field>
        <Field label="Yıldız (isteğe bağlı)">
          <select className={inputClass} value={form.starRating} onChange={set('starRating')}>
            {STAR_OPTIONS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </Field>
        <Field label="Şehir"><input className={inputClass} value={form.city} onChange={set('city')} /></Field>
        <Field label="Ülke"><input className={inputClass} value={form.country} onChange={set('country')} /></Field>
        <div className="sm:col-span-2">
          <Field label="Adres"><input className={inputClass} value={form.address} onChange={set('address')} /></Field>
        </div>
        <div className="sm:col-span-2">
          <Field label="Açıklama" hint="İsteğe bağlı">
            <textarea className={inputClass} rows={3} value={form.description} onChange={set('description')} />
          </Field>
        </div>
        <div className="sm:col-span-2 flex gap-2">
          <Button type="submit" icon="check" disabled={saving} blocked={firstProblem([[form.name.trim(), 'Otel adını yazın.'], [form.city.trim(), 'Şehri yazın.'], [form.country.trim(), 'Ülkeyi yazın.'], [form.address.trim(), 'Adresi yazın.']])}>{saving ? 'Kaydediliyor' : 'Oteli ekle'}</Button>
          <Button type="button" variant="ghost" onClick={onDone}>Vazgeç</Button>
        </div>
      </form>
    </Card>
  );
}

function toContent(h: PartnerHotel): HotelContent {
  return {
    name: h.name, city: h.city, country: h.country, address: h.address, starRating: h.starRating,
    description: h.description, latitude: h.latitude, longitude: h.longitude,
  };
}

/** Edit form: DRAFT/REJECTED edit the hotel directly, PUBLISHED/SUSPENDED edit a content revision (contract 3.3, 4.2). */
function ContentForm({ hotel, view, onSaved, onCancel }: {
  hotel: PartnerHotel; view: HotelContentView | null; onSaved: () => Promise<void>; onCancel: () => void;
}) {
  const toast = useToast();
  const revisionMode = hotel.publicationStatus === 'PUBLISHED' || hotel.publicationStatus === 'SUSPENDED';
  const base: HotelContent = revisionMode && view ? (view.revision?.content ?? view.live) : toContent(hotel);
  const [form, setForm] = useState({
    name: base.name, city: base.city, country: base.country, address: base.address,
    starRating: base.starRating, description: base.description ?? '',
  });
  const [saving, setSaving] = useState(false);
  const [stale, setStale] = useState(false);
  const inFlight = useRef(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm(f => ({ ...f, [k]: k === 'starRating' ? Number(e.target.value) : e.target.value }));
  const valid = form.name.trim() && form.city.trim() && form.country.trim() && form.address.trim();

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!valid || inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    const next: HotelContent = {
      ...base, name: form.name.trim(), city: form.city.trim(), country: form.country.trim(),
      address: form.address.trim(), starRating: form.starRating, description: form.description.trim() || null,
    };
    try {
      if (revisionMode && view) {
        const patch = contentDiff(base, next);
        if (Object.keys(patch).length === 0) { toast.error('Değişiklik yok'); return; }
        await partnerApi.patchContent(hotel.id, { expectedVersion: view.revision ? view.revision.version : view.contentVersion, content: patch });
        toast.success('Değişiklik taslak olarak kaydedildi. İncelemeye göndermeden yayına alınmaz.');
      } else if (hotel.organizationId) {
        await partnerApi.updateHotel(hotel.id, {
          name: next.name, city: next.city, country: next.country, address: next.address, starRating: next.starRating,
          description: next.description, latitude: next.latitude, longitude: next.longitude, organizationId: hotel.organizationId,
        });
        toast.success('Otel bilgileri kaydedildi');
      }
      await onSaved();
      onCancel();
    } catch (err) {
      if (isErrorCode(err, 409, 'VERSION_CONFLICT')) {
        setStale(true);
        toast.error('İçerik başka biri tarafından değiştirildi. Sayfayı yenileyip tekrar deneyin.');
      } else if (isErrorCode(err, 409, 'CONTENT_REQUIRES_REVISION')) {
        toast.error('Yayındaki otelin içeriği değişiklik talebi ile güncellenir. Güncel hali yükleniyor.');
        await onSaved();
        onCancel();
      } else {
        toast.error(err instanceof Error ? err.message : 'Kaydedilemedi');
      }
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="grid gap-3 sm:grid-cols-2 border-t border-outline-variant/40 pt-3">
      {revisionMode && (
        <p className="sm:col-span-2 text-xs text-on-surface-variant">Değişiklikler incelemeden sonra yayınlanır. Şu an yayındaki içerik değişmez.</p>
      )}
      <Field label="Otel adı"><input className={inputClass} value={form.name} onChange={set('name')} /></Field>
      <Field label="Yıldız (beyan edilen, isteğe bağlı)">
        <select className={inputClass} value={form.starRating} onChange={set('starRating')}>
          {STAR_OPTIONS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
      </Field>
      <Field label="Şehir"><input className={inputClass} value={form.city} onChange={set('city')} /></Field>
      <Field label="Ülke"><input className={inputClass} value={form.country} onChange={set('country')} /></Field>
      <div className="sm:col-span-2"><Field label="Adres"><input className={inputClass} value={form.address} onChange={set('address')} /></Field></div>
      <div className="sm:col-span-2"><Field label="Açıklama"><textarea className={inputClass} rows={3} value={form.description} onChange={set('description')} /></Field></div>
      {stale && <p className="sm:col-span-2 text-xs text-error">Kayıt eskidi. Formu kapatıp yeniden açın.</p>}
      <div className="sm:col-span-2 flex gap-2">
        <Button type="submit" icon="check" disabled={saving} blocked={firstProblem([[form.name.trim(), 'Otel adını yazın.'], [form.city.trim(), 'Şehri yazın.'], [form.country.trim(), 'Ülkeyi yazın.'], [form.address.trim(), 'Adresi yazın.'], [!stale, 'Otel bilgisi bu arada değişti. Sayfayı yenileyip yeniden deneyin.']])}>{saving ? 'Kaydediliyor' : 'Kaydet'}</Button>
        <Button type="button" variant="ghost" onClick={onCancel}>Vazgeç</Button>
      </div>
    </form>
  );
}

function PublicationPanel({ hotel, organizationStatus, canManage, photosVersion }: {
  hotel: PartnerHotel; organizationStatus: OrganizationStatus | undefined; canManage: boolean; photosVersion: number;
}) {
  const toast = useToast();
  const { reload } = usePartner();
  const status = hotel.publicationStatus;
  const [requests, setRequests] = useState<PublicationRequestSummary[]>([]);
  const [view, setView] = useState<HotelContentView | null>(null);
  const [note, setNote] = useState('');
  const [missing, setMissing] = useState<string[]>([]);
  const [docsMissing, setDocsMissing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [photos, setPhotos] = useState<HotelMediaItem[]>([]);
  const [counts, setCounts] = useState<{ rooms: number | null; plans: number | null }>({ rooms: null, plans: null });
  const [tourismState, setTourismState] = useState<string | null>(null);
  const [unchecked, setUnchecked] = useState<Set<string>>(new Set());
  const inFlight = useRef(false);
  const revisionMode = status === 'PUBLISHED' || status === 'SUSPENDED';

  const refresh = useCallback(async () => {
    try {
      // staff cannot read publication requests (403): skip the call instead of showing an error
      if (canManage) {
        const reqs = await partnerApi.publicationRequests(hotel.id);
        setRequests(reqs.data ?? []);
      }
      if (canManage) {
        // photos are optional for a request: a failed list only hides the checklist (photos stay in the per-photo queue)
        setPhotos(await hotelMediaApi.list(hotel.id).then(r => r.data ?? [], () => []));
        const [rooms, plans] = await Promise.all([
          partnerApi.roomTypes(hotel.id).then(r => (r.data ?? []).length, () => null),
          partnerApi.ratePlans(hotel.id).then(r => (r.data ?? []).length, () => null),
        ]);
        setCounts({ rooms, plans });
        // s6 item 8: the tourism certificate of this hotel for the list before sending
        if (hotel.organizationId) setTourismState(await hotelDocumentsApi.status(hotel.organizationId).then(
          r => r.data?.requirements.find(q => q.type === 'TOURISM_CERTIFICATE' && q.hotelId === hotel.id)?.state ?? null, () => null));
      }
      if (revisionMode && canManage) setView((await partnerApi.getContent(hotel.id)).data);
      else setView(null);
      setLoadError(null);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Yayın bilgileri yüklenemedi');
    }
  }, [hotel.id, hotel.organizationId, revisionMode, canManage]);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => { if (!cancelled) return refresh(); });
    return () => { cancelled = true; };
  }, [refresh, status, photosVersion]);

  const reloadAll = useCallback(async () => {
    await reload({ organizationId: hotel.organizationId ?? undefined, hotelId: hotel.id });
    await refresh();
  }, [reload, hotel.organizationId, hotel.id, refresh]);

  async function run(action: () => Promise<unknown>, done: string) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setMissing([]);
    setDocsMissing(false);
    try {
      await action();
      toast.success(done);
      setNote('');
      await reloadAll();
    } catch (err) {
      const text = err instanceof Error ? err.message : 'İşlem başarısız';
      const incomplete = isErrorCode(err, 409, 'HOTEL_INCOMPLETE');
      if (incomplete) setMissing(publicationMissing(err instanceof ApiError ? err.body : null));
      if (incomplete) toast.error(HOTEL_INCOMPLETE_MESSAGE);
      else if (isDocumentsMissing(err)) { setDocsMissing(true); toast.error(DOCUMENTS_MISSING_MESSAGE); }
      else if (isErrorCode(err, 409, 'VERSION_CONFLICT')) toast.error('İçerik başka biri tarafından değiştirildi. Yayın bilgileri yenilendi, tekrar deneyin.');
      else toast.error(publicationMediaErrorMessage(err, text));
      await refresh();
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  const pendingIds = pendingPhotoIds(photos).slice(0, MAX_REQUEST_MEDIA);
  const mediaIds = pendingIds.filter(id => !unchecked.has(id));
  const withMedia = <T extends object>(body: T): T & { mediaIds?: string[] } => (pendingIds.length > 0 ? { ...body, mediaIds } : body);
  const photoByStatus = new Map(photos.map(p => [p.id, p]));
  const readiness = canManage && (
    <p className="text-xs text-on-surface-variant" data-testid="publication-readiness">
      {readinessLines(counts.rooms, counts.plans, photos).join(' · ')}
    </p>
  );
  const checklist = pendingIds.length > 0 && (
    <div className="space-y-1" data-testid="publication-media-checklist">
      <p className="text-xs font-semibold text-on-surface-variant">Bu talebe eklenecek fotoğraflar</p>
      <ul className="space-y-1 text-sm">
        {pendingIds.map(id => {
          const p = photoByStatus.get(id);
          return (
            <li key={id}>
              <label className="flex items-center gap-2">
                <input type="checkbox" data-testid="publication-media-check" checked={!unchecked.has(id)} disabled={busy}
                  onChange={e => setUnchecked(prev => { const n = new Set(prev); if (e.target.checked) n.delete(id); else n.add(id); return n; })} />
                <span>{p?.caption || `Fotoğraf ${(p?.sortOrder ?? 0) + 1}`}</span>
              </label>
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-on-surface-variant">Talep onaylandığında işaretli fotoğraflar da onaylanır. İşaretsiz fotoğraflar ayrıca incelenir.</p>
    </div>
  );

  const blocked = submitBlockReason(organizationStatus, canManage);
  const requirements = publicationRequirements({ description: hotel.description, photos, roomTypes: counts.rooms, ratePlans: counts.plans, tourismState });
  const latest = requests[0];
  const openRequest = requests.find(r => r.status === 'SUBMITTED');
  const rejection = status === 'REJECTED' ? requests.find(r => r.decision?.decision === 'REJECT') : undefined;
  const suspension = status === 'SUSPENDED' ? requests.find(r => r.decision?.decision === 'SUSPEND') : undefined;
  const revision = view?.revision ?? null;

  return (
    <Card className="p-4 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-semibold text-on-surface">Yayın durumu: {hotel.name}</h3>
        <StatusPill tone={PUBLICATION_STATUS_TONE[status]}>{PUBLICATION_STATUS_LABEL[status]}</StatusPill>
        {!hotel.active && <StatusPill tone="neutral">Satış duraklatıldı</StatusPill>}
      </div>
      {loadError && <p className="text-xs text-error">{loadError}</p>}
      {!canManage && <p className="text-xs text-on-surface-variant">Yayın işlemleri otel yöneticisi veya işletme sahibi tarafından yapılır.</p>}

      {rejection?.decision?.reason && (
        <p className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">Red gerekçesi: {rejection.decision.reason}</p>
      )}
      {suspension?.decision?.reason && (
        <p className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">Askıya alma gerekçesi: {suspension.decision.reason}</p>
      )}
      {status === 'APPROVED' && <p className="text-sm text-on-surface-variant">Otel onaylandı, platformun yayınlaması bekleniyor.</p>}
      {status === 'ARCHIVED' && <p className="text-sm text-on-surface-variant">Bu otel arşivlendi ve düzenlenemez.</p>}

      {(status === 'DRAFT' || status === 'REJECTED') && (
        <div className="space-y-2">
          <Field label="Not" hint="İsteğe bağlı, incelemeyi yapan yöneticiye iletilir">
            <input className={inputClass} value={note} maxLength={1000} onChange={e => setNote(e.target.value)} disabled={!!blocked} />
          </Field>
          {readiness}
          {canManage && (
            <ul className="space-y-1 text-sm" data-testid="publication-requirements">
              {requirements.map(r => (
                <li key={r.key} className={r.ok ? 'text-on-surface' : 'text-error'}>
                  <span aria-hidden="true" className="material-symbols-outlined align-middle text-[18px]">{r.ok ? 'check_circle' : 'radio_button_unchecked'}</span>{' '}
                  {r.label}<span className="sr-only">{r.ok ? ', tamam' : ', eksik'}</span>
                </li>
              ))}
            </ul>
          )}
          {checklist}
          <div className="flex flex-wrap items-center gap-2">
            <Button icon="send" disabled={busy || !!blocked || (canManage && requirements.some(r => !r.ok))}
              onClick={() => void run(() => partnerApi.submitPublication(hotel.id, withMedia(note.trim() ? { note: note.trim() } : {})), 'Otel incelemeye gönderildi')}>
              {canManage ? submitLabel(requirements) : 'Siteye koy'}
            </Button>
            {canManage && !editing && <Button variant="ghost" icon="edit" onClick={() => setEditing(true)}>Düzenle</Button>}
          </div>
          {blocked && <p className="text-xs text-on-surface-variant">{blocked}</p>}
          {docsMissing && (
            <p className="text-sm text-error" data-testid="documents-missing">
              {DOCUMENTS_MISSING_MESSAGE}{' '}
              <Link href="/partner/documents" className="font-semibold underline">Belgelere git</Link>
            </p>
          )}
          {missing.length > 0 && (
            <ul className="list-disc pl-5 text-sm text-error" data-testid="publication-missing" role="alert">
              {missing.map(k => <li key={k}>{MISSING_LABEL[k]}</li>)}
            </ul>
          )}
        </div>
      )}

      {status === 'SUBMITTED' && (
        <div className="space-y-2">
          <p className="text-sm text-on-surface-variant">Otel platform incelemesinde. Bu sırada düzenleme yapılamaz.</p>
          {canManage && openRequest && (
            <Button variant="secondary" icon="undo" disabled={busy}
              onClick={() => void run(() => partnerApi.withdrawPublication(hotel.id, openRequest.id), 'Talep geri çekildi')}>Geri çek</Button>
          )}
        </div>
      )}

      {revisionMode && canManage && (
        <div className="space-y-2">
          <p className="text-xs text-on-surface-variant">Değişiklikler incelemeden sonra yayınlanır.</p>
          {revision && (
            <p className="text-sm">Değişiklik taslağı #{revision.revisionNo}: <StatusPill tone={revision.status === 'SUBMITTED' ? 'warning' : 'neutral'}>{REVISION_STATUS_LABEL[revision.status]}</StatusPill></p>
          )}
          {revision?.status === 'DRAFT' && checklist}
          <div className="flex flex-wrap items-center gap-2">
            {!editing && revision?.status !== 'SUBMITTED' && (
              <Button variant="secondary" icon="edit" disabled={!view} onClick={() => setEditing(true)}>İçeriği düzenle</Button>
            )}
            {revision?.status === 'DRAFT' && (
              <Button icon="send" disabled={busy || !!blocked}
                onClick={() => void run(() => partnerApi.submitPublication(hotel.id, withMedia({ note: note.trim() || undefined, revisionId: revision.id, expectedVersion: revision.version })), 'Değişiklik incelemeye gönderildi')}>
                İncelemeye gönder
              </Button>
            )}
            {openRequest && revision?.status === 'SUBMITTED' && (
              <Button variant="secondary" icon="undo" disabled={busy}
                onClick={() => void run(() => partnerApi.withdrawPublication(hotel.id, openRequest.id), 'Talep geri çekildi')}>Geri çek</Button>
            )}
          </div>
        </div>
      )}

      {editing && canManage && (revisionMode ? !!view : true) && (
        <ContentForm key={`${hotel.id}-${view?.revision?.version ?? hotel.contentVersion}`} hotel={hotel} view={view}
          onSaved={reloadAll} onCancel={() => setEditing(false)} />
      )}

      {requests.length > 0 && (
        <div>
          <p className="text-xs font-semibold text-on-surface-variant mb-1">Talep geçmişi</p>
          <ul className="space-y-1 text-sm">
            {requests.map(r => (
              <li key={r.id} className="text-on-surface-variant">
                {r.kind === 'INITIAL' ? 'İlk yayın' : 'İçerik değişikliği'} &middot; {new Date(r.submittedAt).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' })} &middot; {labelOf(PUBLICATION_REQUEST_STATUS_LABEL, r.status)}{r.mediaCount > 0 && <span> &middot; {r.mediaCount} fotoğraf</span>}
                {r.decision?.reason && <span>: {r.decision.reason}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
      {latest === undefined && !loadError && <p className="text-xs text-on-surface-variant">Henüz siteye koyma isteği gönderilmedi.</p>}
    </Card>
  );
}

/** D118 entry card: counts of the organisation's packages; hidden when the list cannot be read. */
function PackagesCard({ organizationId }: { organizationId: string }) {
  const [items, setItems] = useState<ManagedCuratedPackage[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    api.get<ManagedCuratedPackage[]>(curatedPackagePaths.partner(organizationId))
      .then(r => { if (!cancelled) setItems(Array.isArray(r.data) ? r.data : null); })
      .catch(() => { if (!cancelled) setItems(null); });
    return () => { cancelled = true; };
  }, [organizationId]);
  if (items === null) return null;
  const count = (s: ManagedCuratedPackage['status']) => items.filter(p => p.status === s).length;
  const btn = `inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold transition-colors ${focusRing}`;
  return (
    <section className="space-y-space-sm" data-testid="packages-entry">
      <PageHeader title={PACKAGE_SHELF_TITLE} />
      <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
        <p className="max-w-prose text-sm text-on-surface-variant">
          {items.length === 0 ? PACKAGE_PARTNER_EMPTY_TEXT : `Yayında ${count('PUBLISHED')} · İncelemede ${count('PENDING_REVIEW')} · Taslak ${count('DRAFT')}`}
        </p>
        <div className="flex flex-wrap gap-2">
          <Link href="/partner/packages" className={`${btn} border border-outline text-primary hover:bg-primary-container/60`}>Paketlerim</Link>
          <Link href="/partner/packages/new" className={`${btn} bg-primary text-on-primary hover:bg-primary-hover active:bg-primary-pressed`}>Yeni paket</Link>
        </div>
      </Card>
    </section>
  );
}

export default function PartnerOrganizationsPage() {
  const { loading, error, memberships, membership, organizationId, hotels, hotelId, hotel, selectHotel, isBusOrg, isCarRentalOrg, isTourOrg } = usePartner();
  const { user } = useAuth();
  const [showHotelForm, setShowHotelForm] = useState(false);
  const [photosVersion, setPhotosVersion] = useState(0);

  const isOwner = membership?.roles.some(r => r.role === 'ORGANIZATION_OWNER') ?? false;
  const staff = isOrgStaff(membership);
  // z3: the waiting list reads documents and status (owner calls, 403 for a "Çalışan"): not for staff
  // D148: the bank account check is for the owner only (payment answers 403 HOTEL_SCOPED to hotel roles)
  const waiting = useWaitingOnYou(staff ? null : membership ?? null, hotels, canViewCompanyMoney(membership));

  if (loading) return <LoadingRows />;
  if (error) return <EmptyState icon="error" title="Yüklenemedi" description={error} />;

  return (
    <div className="space-y-space-lg">
      <WaitingOnYou items={waiting} />
      <BankReviewNote />
      {staff && <StaffHome />}
      {!isBusOrg && !isCarRentalOrg && !isTourOrg && !isHotelStaffOnly(membership) && <OpenRequestsLine organizationId={organizationId} />}
      {!isBusOrg && !isCarRentalOrg && !isTourOrg && membership && hotels.some(h => canManageHotel(membership.roles, h.id)) && <HotelOutlookPanel enabled />}
      {isHotelStaffOnly(membership) && <HotelArrivals compact />}
      <section className="space-y-space-sm">
        <PageHeader
          level={staff ? 2 : 1}
          title="İşletmeler"
          subtitle="Üyesi olduğunuz işletmeler ve rolleriniz"
          actions={<Link href={WIZARD_PATH} className={`inline-flex min-h-11 items-center gap-1.5 rounded-full bg-primary px-4 text-sm font-semibold text-on-primary transition-colors hover:bg-primary-hover active:bg-primary-pressed ${focusRing}`}>Yeni işletme başvurusu</Link>}
        />
        {memberships.length === 0 ? (
          <EmptyState icon="storefront" title="Henüz bir işletmeniz yok"
            description={`İşletmenizi başvuru sihirbazıyla ekleyin: işletme türünü seçin, firma bilgilerinizi girin ve belgelerinizi yükleyin. Başvurunuz Waylo ekibi tarafından incelenir.${user?.email ? ` Bir işletmede çalışıyorsanız yetkiyi işletmenin sahibi verir, ona bu e-posta adresini söyleyin: ${user.email}` : ''}`}
            action={<Link href={WIZARD_PATH} className={`inline-flex min-h-11 items-center rounded-full bg-primary px-4 text-sm font-semibold text-on-primary transition-colors hover:bg-primary-hover active:bg-primary-pressed ${focusRing}`}>İşletme başvurusu yap</Link>} />
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {memberships.map(m => (
              <Card key={m.membershipId} className={m.organizationId === organizationId ? 'min-w-0 p-4 ring-2 ring-primary' : 'min-w-0 p-4'}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="min-w-0 break-words font-semibold text-on-surface">{m.organizationName}</p>
                  <StatusPill tone={STATUS_TONE[m.organizationStatus]}>{organizationStatusText(m.organizationStatus, ORGANIZATION_STATUS_LABEL[m.organizationStatus], m.organizationId === organizationId ? waiting?.length ?? 0 : 0)}</StatusPill>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {m.roles.map((r, i) => (
                    <StatusPill key={i} tone="neutral">
                      {ROLE_LABEL[r.role]}{r.scopeType === 'HOTEL' ? ' (otel)' : ''}
                    </StatusPill>
                  ))}
                </div>
                {m.organizationStatus === 'PENDING' && (
                  <p className="mt-3 text-xs text-on-surface-variant">{pendingOrganizationHint(m.organizationBusinessType)}</p>
                )}
              </Card>
            ))}
          </div>
        )}
      </section>

      {organizationId && !isTourOrg && canViewFinance(membership) && <PackagesCard organizationId={organizationId} />}

      {organizationId && isTourOrg && !staff && (
        <section className="space-y-space-sm" data-testid="tour-next-steps">
          <PageHeader title="Seyahat acentesi" subtitle="Satışa açılmak için sırasıyla tamamlayın" />
          <Card className="p-4 text-sm">
            <ol className="list-decimal space-y-1 pl-5 text-on-surface">
              <li><Link className="underline" href="/partner/tour/documents">Belgeler</Link>: TÜRSAB belgenizi ve vergi levhanızı yükleyin. Waylo onaylayınca turlarınız satılabilir.</li>
              <li><Link className="underline" href="/partner/tour/new">Yeni tur</Link>: programı, fiyatları ve en az bir fotoğrafı girin, kalkış tarihlerini ekleyin.</li>
              <li>Turu incelemeye gönderin. Waylo ekibi inceler, yayınlar veya gerekçesiyle geri gönderir; sonucu e-postayla bildiririz.</li>
            </ol>
          </Card>
        </section>
      )}

      {organizationId && isCarRentalOrg && !staff && (
        <section className="space-y-space-sm" data-testid="car-next-steps">
          <PageHeader title="Araç kiralama" subtitle="Satışa açılmak için sırasıyla tamamlayın" />
          <Card className="p-4 text-sm">
            <ol className="list-decimal space-y-1 pl-5 text-on-surface">
              <li><a className="underline" href="/partner/car/documents">Belgeler</a>: işletme belgelerinizi yükleyin.</li>
              <li><a className="underline" href="/partner/car/branches">Şubeler</a>: araçların teslim alınacağı şubeleri ekleyin.</li>
              <li><a className="underline" href="/partner/car/vehicles">Filo</a>: araçlarınızı ve araç belgelerini ekleyin.</li>
              <li><a className="underline" href="/partner/car/rates">Fiyatlar</a>: günlük fiyatları girin.</li>
            </ol>
          </Card>
        </section>
      )}

      {organizationId && !isBusOrg && !isCarRentalOrg && !isTourOrg && (
        <section className="space-y-space-sm">
          <PageHeader
            title="Oteller"
            subtitle={membership ? `${membership.organizationName} işletmesine ait oteller` : undefined}
            actions={isOwner && !showHotelForm && <Button icon="add" variant="secondary" onClick={() => setShowHotelForm(true)}>Otel ekle</Button>}
          />
          {showHotelForm && <NewHotelForm organizationId={organizationId} onDone={() => setShowHotelForm(false)} />}
          {hotels.length === 0 ? (
            !showHotelForm && (
              <EmptyState icon="hotel" title="Bu işletmede otel yok"
                description={isOwner ? 'İlk otelinizi ekleyerek başlayın.' : 'Otel eklemek için işletme sahibi yetkisi gerekir.'} />
            )
          ) : (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {hotels.map(h => (
                <button key={h.id} type="button" onClick={() => selectHotel(h.id)} aria-pressed={h.id === hotelId}
                  className={`group rounded-xl text-left transition-transform active:scale-[0.99] ${focusRing}`}>
                  <Card className={`overflow-hidden transition-colors ${h.id === hotelId ? 'ring-2 ring-primary' : 'group-hover:border-primary/60 group-hover:bg-surface-container-low'}`}>
                    {membership && canManageHotel(membership.roles, h.id) && <HotelCardCover hotel={h} />}
                    <div className="p-4">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-semibold text-on-surface truncate">{h.name}</p>
                      <StatusPill tone={PUBLICATION_STATUS_TONE[h.publicationStatus]}>{PUBLICATION_STATUS_LABEL[h.publicationStatus]}</StatusPill>
                    </div>
                    {!h.active && <div className="mt-1"><StatusPill tone="neutral">Satış duraklatıldı</StatusPill></div>}
                    <p className="text-sm text-on-surface-variant mt-1">{h.city}, {h.country}</p>
                    <p className="text-xs text-on-surface-variant mt-2">{h.starRating > 0 ? `${h.starRating} yıldız · ` : ''}{h.address}</p>
                    </div>
                  </Card>
                </button>
              ))}
            </div>
          )}
          {hotel && membership && canManageHotel(membership.roles, hotel.id) && (
            <PublicationPanel key={hotel.id} hotel={hotel} organizationStatus={membership?.organizationStatus} photosVersion={photosVersion}
              canManage />
          )}
          {hotel && membership && canManageHotel(membership.roles, hotel.id) && <HotelArrivalFields key={`arrival-${hotel.id}`} hotelId={hotel.id} />}
          {hotel && membership && canManageHotel(membership.roles, hotel.id) && (
            <HotelPhotosPanel key={`photos-${hotel.id}`} hotel={hotel} onChanged={() => setPhotosVersion(v => v + 1)}
              canManage />
          )}
        </section>
      )}
    </div>
  );
}
