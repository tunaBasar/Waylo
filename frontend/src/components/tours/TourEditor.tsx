'use client';

/**
 * DECISIONS-3112 8.2 tour editor of the agency: the draft (texts, plan day by day, included and not included, rules,
 * prices), cover photos (checked by Waylo) and departures (date, time, capacity, own price, minimum, state, cancel).
 * Phone width first; errors stay at their field.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { runAfterGuardBack } from '@/lib/after-unsaved-guard';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Button, Field, LoadingRows, PageHeader, Section, StatusChip, inputClass } from '@/components/panel';
import { ErrorNotice } from '@/components/packages/panel/Dialogs';
import { FileDrop } from '@/components/FileDrop';
import { DepartureEdit } from './DepartureEdit';
import { usePartner } from '@/lib/partner-context';
import { ApiError } from '@/lib/api';
import {
  DEPARTURE_STATE_LABEL, PHOTO_REVIEW_LABEL, TOUR_STATUS_LABEL, TOUR_STATUS_TONE, departureText, formatTry, lines,
  formatDate, meetingHourWarning, partnerTourApi, tourErrorText, validateTour, FREE_CANCEL_DAYS_HINT,
  type ManagedTour, type TourDeparture, type TourFormErrors, type TourPhoto, type TourRequest,
} from '@/lib/tours';

interface Form {
  title: string; summary: string; description: string; departureCity: string; places: string;
  days: string; nights: string; plan: PlanRow[]; included: string; excluded: string;
  meetingPoint: string; languages: string; minAge: string; maxAge: string; accessibilityNote: string;
  freeCancelDays: string; priceAdult: string; priceChild: string; childMaxAge: string; singleSupplement: string;
  /** TOUR-TRUST-CONTRACT 2: optional buyer facts */
  hotel: string; vehicle: string; roommateRule: string; tripPhone: string; complaintContact: string; salesCloseHours: string;
}

/** A plan day with its meals as ticks (TOUR-TRUST-CONTRACT 2). */
interface PlanRow { title: string; text: string; breakfast: boolean; lunch: boolean; dinner: boolean }
const EMPTY_DAY: PlanRow = { title: '', text: '', breakfast: false, lunch: false, dinner: false };

const EMPTY: Form = {
  title: '', summary: '', description: '', departureCity: '', places: '', days: '1', nights: '0', plan: [{ ...EMPTY_DAY }],
  included: '', excluded: '', meetingPoint: '', languages: 'Türkçe', minAge: '', maxAge: '', accessibilityNote: '',
  freeCancelDays: '30', priceAdult: '', priceChild: '', childMaxAge: '', singleSupplement: '',
  hotel: '', vehicle: '', roommateRule: '', tripPhone: '', complaintContact: '', salesCloseHours: '24',
};

const num = (s: string): number | null => (s.trim() === '' ? null : Number(s.replace(',', '.')));

function fromTour(t: ManagedTour): Form {
  const plan = Array.from({ length: t.days }, (_, i) => {
    const d = t.plan.find(p => p.day === i + 1);
    return { title: d?.title ?? '', text: d?.text ?? '', breakfast: !!d?.breakfast, lunch: !!d?.lunch, dinner: !!d?.dinner };
  });
  const s = (n: number | null) => (n == null ? '' : String(n));
  return {
    title: t.title, summary: t.summary, description: t.description ?? '', departureCity: t.departureCity, places: t.places.join('\n'),
    days: String(t.days), nights: String(t.nights), plan, included: t.included.join('\n'), excluded: t.excluded.join('\n'),
    meetingPoint: t.meetingPoint ?? '', languages: t.languages ?? '', minAge: s(t.minAge), maxAge: s(t.maxAge),
    accessibilityNote: t.accessibilityNote ?? '', freeCancelDays: s(t.freeCancelDays ?? 30), priceAdult: s(t.priceAdult),
    priceChild: s(t.priceChild), childMaxAge: s(t.childMaxAge), singleSupplement: s(t.singleSupplement),
    hotel: t.facts?.hotel ?? '', vehicle: t.facts?.vehicle ?? '', roommateRule: t.facts?.roommateRule ?? '',
    tripPhone: t.facts?.tripPhone ?? '', complaintContact: t.facts?.complaintContact ?? '', salesCloseHours: String(t.facts?.salesCloseHours ?? 24),
  };
}

function toRequest(f: Form): TourRequest {
  const days = Number(f.days);
  return {
    title: f.title.trim(), summary: f.summary.trim(), description: f.description.trim() || null, departureCity: f.departureCity.trim(),
    places: lines(f.places), days, nights: Number(f.nights),
    // meals are sent only when the agency ticked at least one meal somewhere: else they stay "not stated"
    plan: f.plan.slice(0, days).map((p, i) => ({ day: i + 1, title: p.title.trim(), text: p.text.trim() || null,
      ...(f.plan.some(x => x.breakfast || x.lunch || x.dinner) ? { breakfast: p.breakfast, lunch: p.lunch, dinner: p.dinner } : {}) })).filter(p => p.title),
    included: lines(f.included), excluded: lines(f.excluded), meetingPoint: f.meetingPoint.trim() || null,
    languages: f.languages.trim() || null, minAge: num(f.minAge), maxAge: num(f.maxAge),
    accessibilityNote: f.accessibilityNote.trim() || null, freeCancelDays: num(f.freeCancelDays), priceAdult: num(f.priceAdult) ?? 0,
    priceChild: num(f.priceChild), childMaxAge: num(f.childMaxAge), singleSupplement: num(f.singleSupplement),
    facts: {
      hotel: f.hotel.trim() || null, vehicle: f.vehicle.trim() || null, roommateRule: f.roommateRule || null,
      tripPhone: f.tripPhone.trim() || null, complaintContact: f.complaintContact.trim() || null,
      salesCloseHours: num(f.salesCloseHours) ?? 24,
    },
  };
}

const MEAL_LABEL = { breakfast: 'Kahvaltı', lunch: 'Öğle yemeği', dinner: 'Akşam yemeği' } as const;

/** Partner answers whose Turkish text comes from the server (scanned tickets, m.10 essential change), else tourErrorText. */
const SERVER_TEXT_CODES = new Set(['TOUR_VOUCHER_SCANNED', 'TOUR_ESSENTIALS_LOCKED']);
function partnerErrorText(e: unknown, fallback: string): string {
  if (e instanceof ApiError && e.code && SERVER_TEXT_CODES.has(e.code) && e.message) return e.message;
  return tourErrorText(e, fallback);
}

function PhotoThumb({ orgId, tourId, photo, editable, onDelete }: {
  orgId: string; tourId: string; photo: TourPhoto; editable: boolean; onDelete: () => void;
}) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let url: string | null = null;
    void partnerTourApi.photoBlob(orgId, tourId, photo.id).then(b => { url = URL.createObjectURL(b); setSrc(url); }).catch(() => setSrc(null));
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [orgId, tourId, photo.id]);
  return (
    <li className="overflow-hidden rounded-xl border border-outline-variant bg-surface-container-lowest">
      {/* eslint-disable-next-line @next/next/no-img-element -- private blob URL, not optimizable */}
      {src ? <img src={src} alt={`Kapak fotoğrafı ${photo.position + 1}`} className="aspect-[4/3] w-full object-cover" />
        : <div className="aspect-[4/3] w-full bg-surface-container" aria-hidden="true" />}
      <div className="flex items-center justify-between gap-2 p-2">
        <StatusChip tone={photo.review === 'APPROVED' ? 'success' : photo.review === 'REJECTED' ? 'error' : 'warning'}>
          {PHOTO_REVIEW_LABEL[photo.review]}
        </StatusChip>
        {editable && <Button type="button" variant="ghost" icon="delete" onClick={onDelete} aria-label="Fotoğrafı sil">Sil</Button>}
      </div>
      {photo.rejectReason && <p className="px-2 pb-2 text-xs text-error">{photo.rejectReason}</p>}
    </li>
  );
}

function DepartureRow({ orgId, tour, d, onChanged }: { orgId: string; tour: ManagedTour; d: TourDeparture; onChanged: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [editing, setEditing] = useState(false);
  const [reason, setReason] = useState('');
  const cancelled = d.state === 'CANCELLED';
  const running = (d as TourDeparture & { refundsRunning?: number }).refundsRunning ?? 0;

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try { await fn(); await onChanged(); } catch (e) { setError(partnerErrorText(e, 'İşlem tamamlanamadı.')); } finally { setBusy(false); }
  }

  return (
    <li className="space-y-2 rounded-xl border border-outline-variant bg-surface-container-lowest p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold text-on-surface">{departureText(d)}</span>
        <StatusChip tone={cancelled ? 'error' : d.state === 'GUARANTEED' ? 'success' : d.state === 'CLOSED' ? 'neutral' : 'info'}>
          {DEPARTURE_STATE_LABEL[d.state]}
        </StatusChip>
      </div>
      <p className="text-sm text-on-surface-variant">
        Kapasite {d.capacity}, satılan {d.sold}, boş {d.free}
        {d.minPeople ? `, en az ${d.minPeople} kişi` : ''}
        {d.priceAdult ? `, yetişkin ${formatTry(d.priceAdult)}` : ''}
        {d.priceChild != null ? `, çocuk ${formatTry(d.priceChild)}` : ''}
      </p>
      {d.cancelReason && <p className="text-sm text-error">İptal gerekçesi: {d.cancelReason}</p>}
      {!cancelled && d.decisionDate && d.state === 'OPEN' && d.minPeople != null && d.sold < d.minPeople && (
        d.decisionPending ? (
          <div role="status" className="space-y-2 rounded-xl bg-error-container/40 p-3">
            <p className="text-sm text-on-surface">
              Asgari katılımcı sayısına ulaşılmadı ve karar günü ({formatDate(d.decisionDate)}) geçti. Karar verene kadar bu kalkışa yeni satış yapılmaz. Waylo kalkışı kendiliğinden iptal etmez.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="secondary" disabled={busy} onClick={() => void run(() => partnerTourApi.goAnyway(orgId, tour.id, d.id))}>Yine de yap</Button>
              <Button type="button" variant="danger" disabled={busy} onClick={() => setCancelling(true)}>İptal et</Button>
            </div>
          </div>
        ) : (
          <p className="text-sm text-on-surface-variant">
            Karar günü {formatDate(d.decisionDate)}. O güne kadar {d.minPeople} kişiye ulaşılmazsa kalkışı yine de yapabilir ya da iptal edebilirsiniz. Karar gününden sonra siz karar verene kadar yeni satış yapılmaz.
          </p>
        )
      )}
      {!cancelled && tour.status !== 'PUBLISHED' && <p className="text-sm text-on-surface-variant">Tur yayına girince bu tarih müşterilere satışa açılır.</p>}
      {cancelled && (running > 0 ? (
        <p className="text-sm text-on-surface-variant">
          {running} müşterinin iadesi sürüyor. Waylo iadeyi otomatik olarak yeniden dener, bir şey yapmanız gerekmez.
        </p>
      ) : <p className="text-sm text-on-surface-variant">Bütün müşterilere ödedikleri tutarın tamamı iade edildi.</p>)}
      {error && <p role="alert" className="text-sm text-error">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Link href={`/partner/tour/${tour.id}/departures/${d.id}`}
          className="inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold text-primary hover:bg-surface-container-low active:bg-surface-container">
          Katılımcılar
        </Link>
        {!cancelled && d.state === 'CLOSED' && <Button type="button" variant="secondary" disabled={busy} onClick={() => void run(() => partnerTourApi.setState(orgId, tour.id, d.id, 'OPEN'))}>Satışa aç</Button>}
        {!cancelled && d.state !== 'GUARANTEED' && <Button type="button" variant="secondary" disabled={busy} title="En az katılımcı sayısına ulaşılmasa da kalkışın kesin olduğunu müşterilere gösterir" onClick={() => void run(() => partnerTourApi.setState(orgId, tour.id, d.id, 'GUARANTEED'))}>Kesin hareket olarak işaretle</Button>}
        {!cancelled && d.state !== 'CLOSED' && <Button type="button" variant="secondary" disabled={busy} onClick={() => void run(() => partnerTourApi.setState(orgId, tour.id, d.id, 'CLOSED'))}>Satışı durdur</Button>}
        {!cancelled && !editing && <Button type="button" variant="secondary" disabled={busy} onClick={() => setEditing(true)}>Fiyat ve kapasiteyi değiştir</Button>}
        {!cancelled && <Button type="button" variant="danger" disabled={busy} onClick={() => setCancelling(true)}>Kalkışı iptal et</Button>}
        {cancelled && running > 0 && <Button type="button" variant="secondary" disabled={busy} onClick={() => void run(() => partnerTourApi.cancelDeparture(orgId, tour.id, d.id, d.cancelReason ?? 'İptal'))}>İadeleri yeniden dene</Button>}
      </div>
      {editing && <DepartureEdit orgId={orgId} tourId={tour.id} d={d} onDone={saved => { setEditing(false); if (saved) void onChanged(); }} />}
      {cancelling && (
        <div className="space-y-2 rounded-xl bg-error-container/40 p-3">
          <p className="text-sm text-on-surface">
            Bu kalkışı satın alan her müşteriye ödediği tutarın tamamı (indirim ve puanlarla birlikte) iade edilir ve müşterilere e-posta gider. Bu satışlardan size ödeme yapılmaz, komisyon da kesilmez. Bu işlem geri alınamaz. Okutulmuş bileti olan bir kalkışı iptal etmek için Waylo&apos;ya yazın.
          </p>
          <Field label="İptal gerekçesi" hint="5 ile 500 karakter. Gerekçe müşterilere gösterilir, örneğin yetersiz katılım.">
            <textarea className={inputClass} rows={3} maxLength={500} value={reason} onChange={e => setReason(e.target.value)} />
          </Field>
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setCancelling(false)}>Vazgeç</Button>
            <Button type="button" variant="danger" disabled={busy || reason.trim().length < 5}
              onClick={() => void run(async () => { await partnerTourApi.cancelDeparture(orgId, tour.id, d.id, reason.trim()); setCancelling(false); })}>
              İptal et ve iade et
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}

function NewDeparture({ orgId, tourId, onAdded }: { orgId: string; tourId: string; onAdded: () => Promise<void> }) {
  const [date, setDate] = useState('');
  const [time, setTime] = useState('08:00');
  const [capacity, setCapacity] = useState('');
  const [minPeople, setMinPeople] = useState('');
  const [priceAdult, setPriceAdult] = useState('');
  const [priceChild, setPriceChild] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function add() {
    const cap = Number(capacity);
    if (!date) { setError('Tarihi seçin.'); return; }
    if (!Number.isInteger(cap) || cap < 1 || cap > 1000) { setError('Kapasite 1 ile 1000 arasında olmalıdır.'); return; }
    setBusy(true);
    setError(null);
    try {
      await partnerTourApi.addDeparture(orgId, tourId, {
        date, time, capacity: cap, minPeople: num(minPeople), priceAdult: num(priceAdult), priceChild: num(priceChild),
      });
      setDate(''); setCapacity(''); setMinPeople(''); setPriceAdult(''); setPriceChild('');
      await onAdded();
    } catch (e) {
      setError(tourErrorText(e, 'Kalkış eklenemedi.'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <Field label="Tarih"><input type="date" className={inputClass} value={date} onChange={e => setDate(e.target.value)} /></Field>
      <Field label="Saat"><input type="time" className={inputClass} value={time} onChange={e => setTime(e.target.value)} /></Field>
      <Field label="Kapasite (kişi)"><input inputMode="numeric" className={inputClass} value={capacity} onChange={e => setCapacity(e.target.value)} /></Field>
      <Field label="En az katılımcı" hint="Boş bırakılabilir. Bu sayıda ödenmiş yer olunca kalkış kendiliğinden kesinleşir. Karar günü kalkıştan 20 gün öncedir, bu yüzden en az katılımcı ancak 20 günden uzak bir tarih için girilebilir. Ulaşılmazsa kalkışı yine de yapabilir ya da iptal edebilirsiniz, iptalde müşterilerin ödediği tutarın tamamı iade edilir."><input inputMode="numeric" className={inputClass} value={minPeople} onChange={e => setMinPeople(e.target.value)} /></Field>
      <Field label="Bu tarihe özel yetişkin fiyatı" hint="Boşsa tur fiyatı geçerlidir."><input inputMode="decimal" className={inputClass} value={priceAdult} onChange={e => setPriceAdult(e.target.value)} /></Field>
      <Field label="Bu tarihe özel çocuk fiyatı"><input inputMode="decimal" className={inputClass} value={priceChild} onChange={e => setPriceChild(e.target.value)} /></Field>
      {error && <p role="alert" className="text-sm text-error sm:col-span-3">{error}</p>}
      <div className="sm:col-span-3"><Button type="button" icon="add" disabled={busy} onClick={() => void add()}>Kalkış ekle</Button></div>
    </div>
  );
}

export function TourEditor({ tourId }: { tourId: string | null }) {
  const router = useRouter();
  const { organizationId, hasUnsavedChanges, setHasUnsavedChanges } = usePartner();
  const [tour, setTour] = useState<ManagedTour | null>(null);
  const [form, setForm] = useState<Form>(EMPTY);
  // s4: the meeting hour and the hour named on day 1 of the programme must agree
  const meetingWarning = meetingHourWarning(form.meetingPoint, form.plan[0] ? `${form.plan[0].title} ${form.plan[0].text}` : '');
  const [errors, setErrors] = useState<TourFormErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!tourId);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const editable = !tour || tour.status === 'DRAFT' || tour.status === 'REJECTED';

  // a draft saved on /new keeps working here (photos, departures) until the page has moved to its own address
  const idRef = useRef(tourId);
  useEffect(() => { if (tour) idRef.current = tour.id; }, [tour]);
  const load = useCallback(async () => {
    const id = idRef.current;
    if (!organizationId || !id) return;
    setLoading(!!tourId);
    try {
      const t = (await partnerTourApi.get(organizationId, id)).data;
      setTour(t);
      setForm(fromTour(t));
      setLoadFailed(false);
      setError(null);
    } catch (e) {
      // never fall back to the empty "new tour" form: saving it would create a second tour
      setLoadFailed(true);
      setError(tourErrorText(e, 'Tur yüklenemedi.'));
    } finally {
      setLoading(false);
    }
  }, [organizationId, tourId]);

  // fetch on mount; state is set after the response
  useEffect(() => { void load(); }, [load]);

  // after the first save go on at the tour's own page, once the unsaved-changes guard has stepped back
  const savedNewId = !tourId && tour && !hasUnsavedChanges ? tour.id : null;
  useEffect(() => {
    if (!savedNewId) return;
    return runAfterGuardBack(window, () => router.replace(`/partner/tour/${savedNewId}`));
  }, [savedNewId, router]);

  function set<K extends keyof Form>(k: K, v: Form[K]) {
    setForm(f => ({ ...f, [k]: v }));
    setHasUnsavedChanges(true);
  }

  function setDays(v: string) {
    const n = Math.max(1, Math.min(60, Number(v) || 1));
    setForm(f => ({ ...f, days: v, plan: Array.from({ length: n }, (_, i) => f.plan[i] ?? { ...EMPTY_DAY }) }));
    setHasUnsavedChanges(true);
  }

  async function save() {
    const req = toRequest(form);
    const e = validateTour(req);
    setErrors(e);
    if (Object.keys(e).length > 0) {
      // keyboard and screen reader users land on the first wrong field, not on the button at the bottom
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    if (!organizationId) return;
    setBusy(true);
    setError(null);
    try {
      const saved = tour ? (await partnerTourApi.update(organizationId, tour.id, req)).data : (await partnerTourApi.create(organizationId, req)).data;
      setHasUnsavedChanges(false);
      // keep the saved tour at once: a second click while the page changes is an update, never a second draft
      setTour(saved);
      setForm(fromTour(saved));
    } catch (err) {
      setError(partnerErrorText(err, 'Tur kaydedilemedi.'));
    } finally {
      setBusy(false);
    }
  }

  async function act(action: 'submit' | 'withdraw') {
    if (!organizationId || !tour) return;
    setBusy(true);
    setError(null);
    try {
      const r = action === 'submit' ? await partnerTourApi.submit(organizationId, tour.id) : await partnerTourApi.withdraw(organizationId, tour.id);
      setTour(r.data);
      setForm(fromTour(r.data));
    } catch (err) {
      setError(partnerErrorText(err, action === 'submit' ? 'Tur incelemeye gönderilemedi.' : 'Tur geri çekilemedi.'));
    } finally {
      setBusy(false);
    }
  }

  async function upload(file: File) {
    if (!organizationId || !tour) return;
    setError(null);
    try { await partnerTourApi.uploadPhoto(organizationId, tour.id, file); await load(); } catch (e) { setError(tourErrorText(e, 'Fotoğraf yüklenemedi.')); }
  }

  if (loading) return <LoadingRows rows={6} />;
  if (tourId && (loadFailed || !tour)) {
    return (
      <div className="space-y-4">
        <PageHeader title="Tur" back={{ href: '/partner/tour', label: 'Turlar' }} />
        <ErrorNotice text={error ?? 'Tur yüklenemedi.'} />
        <Button type="button" variant="secondary" onClick={() => void load()}>Yeniden dene</Button>
      </div>
    );
  }

  const text = (k: keyof Form, label: string, opts: { hint?: string; area?: number; max?: number; mode?: 'numeric' | 'decimal' } = {}) => (
    <Field label={label} hint={opts.hint} error={errors[k as keyof TourFormErrors]}>
      {opts.area
        ? <textarea className={inputClass} rows={opts.area} maxLength={opts.max} disabled={!editable} value={form[k] as string} onChange={e => set(k, e.target.value as never)}
            aria-invalid={errors[k as keyof TourFormErrors] ? true : undefined} />
        : <input className={inputClass} inputMode={opts.mode} maxLength={opts.max} disabled={!editable} value={form[k] as string} onChange={e => set(k, e.target.value as never)}
            aria-invalid={errors[k as keyof TourFormErrors] ? true : undefined} />}
    </Field>
  );

  const formSections = (
    <>
      <Section title="Temel bilgiler">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">{text('title', 'Tur adı', { max: 100 })}</div>
          <div className="sm:col-span-2">{text('summary', 'Kısa özet', { area: 2, max: 300 })}</div>
          <div className="sm:col-span-2">{text('description', 'Açıklama', { area: 5, max: 4000 })}</div>
          {text('departureCity', 'Kalkış şehri', { max: 80 })}
          {text('places', 'Gezilecek yerler', { area: 3, hint: 'Her satıra bir yer yazın.' })}
          <Field label="Gün" error={errors.days}><input inputMode="numeric" className={inputClass} disabled={!editable} value={form.days} onChange={e => setDays(e.target.value)} aria-invalid={errors.days ? true : undefined} /></Field>
          {text('nights', 'Gece', { mode: 'numeric' })}
        </div>
      </Section>

      <Section title="Gün gün program">
        <ol className="space-y-4">
          {form.plan.map((p, i) => (
            <li key={i} className="grid gap-2">
              <Field label={`${i + 1}. gün başlığı`}>
                <input className={inputClass} maxLength={120} disabled={!editable} value={p.title}
                  onChange={e => set('plan', form.plan.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))} />
              </Field>
              <Field label={`${i + 1}. gün programı`}>
                <textarea className={inputClass} rows={3} maxLength={2000} disabled={!editable} value={p.text}
                  onChange={e => set('plan', form.plan.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} />
              </Field>
              <fieldset className="flex flex-wrap gap-4">
                <legend className="text-xs text-on-surface-variant">{`${i + 1}. gün fiyata dahil yemekler`}</legend>
                {(['breakfast', 'lunch', 'dinner'] as const).map(m => (
                  <label key={m} className="flex min-h-11 items-center gap-2 text-sm text-on-surface">
                    <input type="checkbox" disabled={!editable} checked={p[m]}
                      onChange={e => set('plan', form.plan.map((x, j) => (j === i ? { ...x, [m]: e.target.checked } : x)))} />
                    {MEAL_LABEL[m]}
                  </label>
                ))}
              </fieldset>
            </li>
          ))}
        </ol>
      </Section>

      <Section title="Dahil olanlar ve olmayanlar">
        <div className="grid gap-4 sm:grid-cols-2">
          {text('included', 'Fiyata dahil', { area: 5, hint: 'Her satıra bir madde.' })}
          {text('excluded', 'Fiyata dahil değil', { area: 5, hint: 'Her satıra bir madde.' })}
        </div>
      </Section>

      <Section title="Kurallar ve bilgiler">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            {text('meetingPoint', 'Buluşma noktası', { max: 300 })}
            {meetingWarning && <p role="status" className="mt-1 text-sm text-error" data-testid="meeting-hour-warning">{meetingWarning}</p>}
          </div>
          {text('languages', 'Rehberlik dilleri', { max: 200 })}
          {text('freeCancelDays', 'Kalkıştan kaç gün öncesine kadar ücretsiz iptal edilebilir?', { mode: 'numeric', hint: FREE_CANCEL_DAYS_HINT })}
          {text('minAge', 'Alt yaş sınırı', { mode: 'numeric' })}
          {text('maxAge', 'Üst yaş sınırı', { mode: 'numeric' })}
          <div className="sm:col-span-2">{text('accessibilityNote', 'Erişilebilirlik notu', { area: 2, max: 1000 })}</div>
        </div>
      </Section>

      <Section title="Müşterinin sorduğu bilgiler" description="Hepsi isteğe bağlıdır. Doldurduklarınız tur sayfasında, siparişte ve rezervasyon belgesinde gösterilir.">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">{text('hotel', 'Konaklama', { max: 300, hint: "Örnek: Göreme'de 4 yıldızlı otel ya da dengi. Otelin adını biliyorsanız yazın." })}</div>
          {text('vehicle', 'Araç', { max: 200, hint: 'Örnek: 46 koltuklu klimalı otobüs' })}
          <Field label="Yalnız gelen ya da oda arkadaşı vazgeçen katılımcı">
            <select className={inputClass} disabled={!editable} value={form.roommateRule} onChange={e => set('roommateRule', e.target.value)}>
              <option value="">Belirtilmedi</option>
              <option value="SINGLE_SUPPLEMENT">Tek kişilik odada kalır, tek kişilik oda farkı uygulanır</option>
              <option value="SHARE_SAME_GENDER">Aynı cinsiyetten bir katılımcıyla oda paylaşır</option>
            </select>
          </Field>
          {text('tripPhone', 'Yolculukta aranacak telefon', { max: 30, hint: 'Örnek: +90 532 000 00 00 (rehber veya acente)' })}
          {text('complaintContact', 'Şikayet için iletişim', { max: 300, hint: 'Örnek: sikayet@acente.com.tr veya 0232 000 00 00' })}
          {text('salesCloseHours', 'Satış kalkıştan kaç saat önce kapansın', { mode: 'numeric', hint: '2 ile 168 saat arası, müşteri tur sayfasında görür. Örnek: 24' })}
        </div>
      </Section>

      <Section title="Fiyat" description="Fiyatlar kişi başı, Türk lirası ve vergiler dahildir.">
        <div className="grid gap-4 sm:grid-cols-2">
          {text('priceAdult', 'Yetişkin fiyatı', { mode: 'decimal' })}
          {text('singleSupplement', 'Tek kişilik oda farkı', { mode: 'decimal', hint: 'Boşsa tek kişilik oda sunulmaz.' })}
          {text('priceChild', 'Çocuk fiyatı', { mode: 'decimal', hint: 'Boşsa çocuklar yetişkin fiyatı öder.' })}
          {text('childMaxAge', 'Çocuk fiyatının geçerli olduğu en büyük yaş', { mode: 'numeric' })}
        </div>
      </Section>

      {editable && (
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" disabled={busy} onClick={() => void save()}>{tour ? 'Kaydet' : 'Taslak olarak kaydet'}</Button>
        </div>
      )}

    </>
  );
  const photoSection = tour && organizationId ? (
          <Section title="Kapak fotoğrafları" description="JPEG, PNG veya WebP, en çok 10 MB. Fotoğraflar Waylo ekibi onayladıktan sonra müşterilere gösterilir.">
            {tour.photos.length > 0 && (
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {tour.photos.map(p => (
                  <PhotoThumb key={p.id} orgId={organizationId} tourId={tour.id} photo={p} editable={editable}
                    onDelete={() => void partnerTourApi.deletePhoto(organizationId, tour.id, p.id).then(load).catch(e => setError(tourErrorText(e, 'Fotoğraf silinemedi.')))} />
                ))}
              </ul>
            )}
            {editable && (
              <div className="mt-3 space-y-2">
                <FileDrop label="Kapak fotoğrafı" value={photoFile} onChange={setPhotoFile} accept="image/jpeg,image/png,image/webp"
                  hint="JPEG, PNG veya WebP, en fazla 10 MB" />
                <Button type="button" icon="upload" disabled={!photoFile || busy}
                  onClick={() => { if (photoFile) void upload(photoFile).then(() => setPhotoFile(null)); }}>Fotoğrafı yükle</Button>
              </div>
            )}
          </Section>
  ) : null;
  const departureSection = tour && organizationId ? (
          <Section title="Kalkış tarihleri">
            {tour.departures.length > 0 ? (
              <ul className="mb-4 space-y-3">
                {tour.departures.map(d => <DepartureRow key={d.id} orgId={organizationId} tour={tour} d={d} onChanged={load} />)}
              </ul>
            ) : <p className="mb-4 text-sm text-on-surface-variant">Henüz kalkış tarihi yok.</p>}
            <NewDeparture orgId={organizationId} tourId={tour.id} onAdded={load} />
          </Section>
  ) : null;

  return (
    <div className="space-y-6">
      <PageHeader title={tour ? tour.title : 'Yeni tur'} back={{ href: '/partner/tour', label: 'Turlar' }}
        actions={tour ? (
          <div className="flex flex-wrap items-center gap-2">
            <StatusChip tone={TOUR_STATUS_TONE[tour.status]}>{TOUR_STATUS_LABEL[tour.status]}</StatusChip>
            {(tour.status === 'DRAFT' || tour.status === 'REJECTED') && (
              <Button type="button" disabled={busy || hasUnsavedChanges} onClick={() => void act('submit')}>İncelemeye gönder</Button>
            )}
            {(tour.status === 'PENDING_REVIEW' || tour.status === 'PUBLISHED') && (
              <Button type="button" variant="secondary" disabled={busy} onClick={() => void act('withdraw')}>
                {tour.status === 'PUBLISHED' ? 'Yayından kaldır ve düzenle' : 'İncelemeden geri çek'}
              </Button>
            )}
          </div>
        ) : undefined} />
      {tour && (tour.status === 'DRAFT' || tour.status === 'REJECTED') && (
        <p className="text-sm text-on-surface-variant">
          {hasUnsavedChanges ? 'Önce değişikliklerinizi kaydedin, sonra turu incelemeye gönderin.'
            : 'Hazır olduğunda turu incelemeye gönderin: en az bir kapak fotoğrafı gerekir. Waylo ekibi inceler, yayına alır veya gerekçesiyle geri gönderir; sonucu e-postayla bildiririz.'}
        </p>
      )}
      {tour?.status === 'REJECTED' && tour.rejectionReason && <ErrorNotice text={`Waylo turu geri gönderdi: ${tour.rejectionReason}`} />}
      {!editable && <p className="text-sm text-on-surface-variant">Tur incelemede veya yayında. Değiştirmek için önce yukarıdaki düğmeyle geri çekin. Kalkış tarihlerini her zaman yönetebilirsiniz.</p>}
      <ErrorNotice text={error} />

      {tour && organizationId && !editable && (
        <>
          {departureSection}
          <details className="rounded-xl border border-outline-variant bg-surface-container-lowest p-4" data-testid="tour-locked-form">
            <summary className="cursor-pointer font-semibold text-on-surface">Tur bilgileri ve fotoğraflar (incelemede veya yayında, değiştirmek için geri çekin)</summary>
            <div className="mt-4 space-y-6">
      {formSections}
          {photoSection}
            </div>
          </details>
        </>
      )}

      {(editable || !tour || !organizationId) && (
        <>
      {formSections}
      {tour && organizationId && (
        <>
          {photoSection}
          {departureSection}
        </>
      )}
        </>
      )}
    </div>
  );
}
