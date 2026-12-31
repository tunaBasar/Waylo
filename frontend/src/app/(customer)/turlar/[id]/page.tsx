'use client';

/**
 * DECISIONS-3112 8.3 and 8.4 tour page: photos, program day by day, included and not included, rules, the agency's
 * name and TÜRSAB number, then the booking: departure, travellers (identity and birth date, guardian under 18),
 * single rooms, contact. The order is a package order with one TOUR item; price and dates come from the server hold.
 */
import { use, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ApiError, connectionErrorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { currentLoginUrl } from '@/lib/surface';
import {
  AGENCY_CANCEL_NOTE, DEPARTURE_STATE_LABEL, EMPTY_TRAVELLER, cancelTermsText, departurePrice, departureText, durationText,
  formatTry, needsGuardian, partyTotal, tourApi, tourErrorText, tourOrderRequest, tourPhotoSrc, validateTravellers,
  type PublicTour, type Traveller, type TravellerErrors,
} from '@/lib/tours';

const input = 'mt-1 min-h-11 w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 text-sm text-on-surface';
const label = 'block text-xs text-on-surface-variant';

function FieldError({ text }: { text?: string }) {
  return text ? <p role="alert" className="mt-1 text-xs text-error">{text}</p> : null;
}

function TravellerForm({ i, t, all, departureDate, errors, onChange }: {
  i: number; t: Traveller; all: Traveller[]; departureDate: string; errors: TravellerErrors; onChange: (t: Traveller) => void;
}) {
  const minor = !!t.birthDate && needsGuardian(t.birthDate, departureDate);
  const adults = all.map((x, k) => ({ x, k })).filter(({ x, k }) => k !== i && x.birthDate && !needsGuardian(x.birthDate, departureDate));
  const id = `tr-${i}`;
  return (
    <fieldset className="space-y-3 rounded-xl border border-outline-variant p-4">
      <legend className="px-1 text-sm font-semibold text-on-surface">{i + 1}. katılımcı</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label htmlFor={`${id}-fn`} className={label}>Ad</label>
          <input id={`${id}-fn`} className={input} autoComplete="given-name" value={t.firstName} onChange={e => onChange({ ...t, firstName: e.target.value })} />
          <FieldError text={errors.firstName} /></div>
        <div><label htmlFor={`${id}-ln`} className={label}>Soyad</label>
          <input id={`${id}-ln`} className={input} autoComplete="family-name" value={t.lastName} onChange={e => onChange({ ...t, lastName: e.target.value })} />
          <FieldError text={errors.lastName} /></div>
        <div><label htmlFor={`${id}-it`} className={label}>Kimlik türü</label>
          <select id={`${id}-it`} className={input} value={t.identityType} onChange={e => onChange({ ...t, identityType: e.target.value as Traveller['identityType'] })}>
            <option value="TCKN">T.C. kimlik numarası</option>
            <option value="PASSPORT">Pasaport</option>
          </select></div>
        <div><label htmlFor={`${id}-in`} className={label}>{t.identityType === 'TCKN' ? 'T.C. kimlik numarası' : 'Pasaport numarası'}</label>
          <input id={`${id}-in`} className={input} inputMode={t.identityType === 'TCKN' ? 'numeric' : 'text'} autoComplete="off"
            value={t.identityNumber} onChange={e => onChange({ ...t, identityNumber: e.target.value })} />
          <FieldError text={errors.identityNumber} /></div>
        {t.identityType === 'PASSPORT' && (
          <div><label htmlFor={`${id}-na`} className={label}>Uyruk (ülke kodu, örneğin DE)</label>
            <input id={`${id}-na`} className={input} maxLength={2} value={t.nationality ?? ''} onChange={e => onChange({ ...t, nationality: e.target.value })} />
            <FieldError text={errors.nationality} /></div>
        )}
        <div><label htmlFor={`${id}-bd`} className={label}>Doğum tarihi</label>
          <input id={`${id}-bd`} type="date" className={input} value={t.birthDate} onChange={e => onChange({ ...t, birthDate: e.target.value })} />
          <FieldError text={errors.birthDate} /></div>
      </div>
      {minor && (
        <div className="space-y-3 rounded-lg bg-surface-container-low p-3">
          <p className="text-sm text-on-surface">Bu katılımcı kalkış günü 18 yaşından küçük. Veli bilgisi gerekir.</p>
          {adults.length > 0 && (
            <div><label htmlFor={`${id}-go`} className={label}>Veli</label>
              <select id={`${id}-go`} className={input} value={t.guardianOf ?? ''}
                onChange={e => onChange({ ...t, guardianOf: e.target.value === '' ? null : Number(e.target.value) })}>
                <option value="">Başka bir kişi</option>
                {adults.map(({ x, k }) => <option key={k} value={k + 1}>{`${x.firstName} ${x.lastName}`.trim() || `${k + 1}. katılımcı`}</option>)}
              </select>
              <FieldError text={errors.guardianOf} /></div>
          )}
          {t.guardianOf == null && (
            <div><label htmlFor={`${id}-gn`} className={label}>Veli adı soyadı</label>
              <input id={`${id}-gn`} className={input} value={t.guardianName ?? ''} onChange={e => onChange({ ...t, guardianName: e.target.value })} />
              <FieldError text={errors.guardianName} /></div>
          )}
          <div><label htmlFor={`${id}-gp`} className={label}>Veli telefonu</label>
            <input id={`${id}-gp`} type="tel" className={input} placeholder="+90 532 000 00 00" value={t.guardianPhone ?? ''}
              onChange={e => onChange({ ...t, guardianPhone: e.target.value })} />
            <FieldError text={errors.guardianPhone} /></div>
        </div>
      )}
    </fieldset>
  );
}

export default function TourDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const [tour, setTour] = useState<PublicTour | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [departureId, setDepartureId] = useState<string | null>(null);
  const [travellers, setTravellers] = useState<Traveller[]>([{ ...EMPTY_TRAVELLER }]);
  const [singleRooms, setSingleRooms] = useState(0);
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState<string | null>(null);
  const [errors, setErrors] = useState<TravellerErrors[]>([]);
  const [contactError, setContactError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [buying, setBuying] = useState(false);
  const [photo, setPhoto] = useState(0);

  useEffect(() => {
    tourApi.get(id)
      .then(r => { setTour(r.data); setDepartureId(r.data.departures[0]?.id ?? null); })
      .catch(e => setLoadError(e instanceof ApiError && e.status === 404 ? 'Bu tur yayında değil.' : connectionErrorText(e) ?? 'Tur yüklenemedi.'));
  }, [id]);

  const contactEmail = email ?? user?.email ?? '';

  const departure = tour?.departures.find(d => d.id === departureId) ?? null;
  const total = useMemo(() => (tour && departure
    ? partyTotal(departurePrice(tour, departure), travellers.map(t => t.birthDate), departure.date, singleRooms) : null),
  [tour, departure, travellers, singleRooms]);

  if (loadError) return <p role="alert" className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{loadError}</p>;
  if (!tour) return <p className="py-12 text-center text-sm text-on-surface-variant">Tur yükleniyor...</p>;

  const photos = tour.photoUrls.map(tourPhotoSrc).filter((s): s is string => !!s);
  const today = new Date().toISOString().slice(0, 10);

  async function buy() {
    if (!tour || !departure) return;
    const e = validateTravellers(travellers, departure.date, today, { minAge: tour.minAge, maxAge: tour.maxAge });
    setErrors(e);
    const contactOk = /^\+?[0-9 ()-]{10,20}$/.test(phone.trim()) && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(contactEmail.trim());
    setContactError(contactOk ? null : 'Geçerli bir telefon numarası ve e-posta adresi yazın.');
    if (e.some(x => Object.keys(x).length > 0) || !contactOk) return;
    if (travellers.length > departure.free) { setError(`Bu kalkışta ${departure.free} boş yer var.`); return; }
    if (authLoading) return;
    if (!user) { router.push(currentLoginUrl()); return; }
    setBuying(true);
    setError(null);
    try {
      const res = await tourApi.order(tourOrderRequest(departure.id, travellers, singleRooms, { phone, email: contactEmail }));
      router.push(`/orders?created=${encodeURIComponent(res.data.id)}`);
    } catch (err) {
      setError(err instanceof ApiError && err.code === 'COMMISSION_RATE_MISSING' ? err.message : tourErrorText(err, 'Rezervasyon yapılamadı.'));
    } finally {
      setBuying(false);
    }
  }

  return (
    <article className="space-y-space-lg">
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight text-on-surface lg:text-3xl">{tour.title}</h1>
        <p className="text-sm text-on-surface-variant">{tour.departureCity} kalkışlı, {durationText(tour.days, tour.nights)}{tour.places.length ? `, ${tour.places.join(', ')}` : ''}</p>
        <p className="text-sm text-on-surface-variant">
          Düzenleyen: <span className="font-medium text-on-surface">{tour.agencyName}</span>
          {tour.tursabNumber && <>, TÜRSAB belge no <span className="font-medium text-on-surface">{tour.tursabNumber}</span></>}
        </p>
      </header>

      {photos.length > 0 && (
        <figure className="space-y-2">
          {/* eslint-disable-next-line @next/next/no-img-element -- photos come from the API host */}
          <img src={photos[photo]} alt={`${tour.title}, fotoğraf ${photo + 1}`} className="aspect-[16/9] w-full rounded-xl object-cover" />
          {photos.length > 1 && (
            <div className="flex gap-2 overflow-x-auto" role="group" aria-label="Fotoğraflar">
              {photos.map((s, i) => (
                <button key={s} type="button" onClick={() => setPhoto(i)} aria-label={`Fotoğraf ${i + 1}`} aria-pressed={photo === i}
                  className={`h-14 w-20 shrink-0 overflow-hidden rounded-lg border-2 ${photo === i ? 'border-primary' : 'border-transparent'}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- thumbnail */}
                  <img src={s} alt="" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </figure>
      )}

      <div className="grid gap-space-lg lg:grid-cols-[1fr_380px]">
        <div className="space-y-space-md">
          <section>
            <p className="text-base text-on-surface">{tour.summary}</p>
            {tour.description && <p className="mt-2 whitespace-pre-line text-sm text-on-surface-variant">{tour.description}</p>}
          </section>
          {tour.plan.length > 0 && (
            <section aria-labelledby="plan-h">
              <h2 id="plan-h" className="text-lg font-semibold text-on-surface">Program</h2>
              <ol className="mt-2 space-y-3 border-l-2 border-outline-variant pl-4">
                {tour.plan.map(p => (
                  <li key={p.day}>
                    <p className="text-sm font-semibold text-on-surface">{p.day}. gün: {p.title}</p>
                    {p.text && <p className="mt-0.5 whitespace-pre-line text-sm text-on-surface-variant">{p.text}</p>}
                  </li>
                ))}
              </ol>
            </section>
          )}
          <section className="grid gap-4 sm:grid-cols-2">
            {tour.included.length > 0 && (
              <div><h2 className="text-base font-semibold text-on-surface">Fiyata dahil</h2>
                <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-on-surface-variant">{tour.included.map(s => <li key={s}>{s}</li>)}</ul></div>
            )}
            {tour.excluded.length > 0 && (
              <div><h2 className="text-base font-semibold text-on-surface">Fiyata dahil değil</h2>
                <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-on-surface-variant">{tour.excluded.map(s => <li key={s}>{s}</li>)}</ul></div>
            )}
          </section>
          <section className="space-y-1 text-sm text-on-surface-variant">
            <h2 className="text-base font-semibold text-on-surface">Bilmeniz gerekenler</h2>
            {tour.meetingPoint && <p>Buluşma noktası: {tour.meetingPoint}</p>}
            {tour.languages && <p>Rehberlik dili: {tour.languages}</p>}
            {(tour.minAge != null || tour.maxAge != null) && (
              <p>Yaş sınırı: {tour.minAge != null ? `${tour.minAge} yaş ve üzeri` : ''}{tour.minAge != null && tour.maxAge != null ? ', ' : ''}{tour.maxAge != null ? `en çok ${tour.maxAge} yaş` : ''}</p>
            )}
            {tour.accessibilityNote && <p>Erişilebilirlik: {tour.accessibilityNote}</p>}
            <p>{cancelTermsText(tour.freeCancelDays)}</p>
            <p>{AGENCY_CANCEL_NOTE}</p>
          </section>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start" aria-labelledby="book-h">
          <h2 id="book-h" className="text-lg font-semibold text-on-surface">Rezervasyon</h2>
          {tour.departures.length === 0 ? (
            <p className="text-sm text-on-surface-variant">Şu anda satışta kalkış tarihi yok.</p>
          ) : (
            <>
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium text-on-surface">Kalkış tarihi</legend>
                {tour.departures.map(d => (
                  <label key={d.id} className={`flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm ${d.id === departureId ? 'border-primary bg-primary-container/20' : 'border-outline-variant'}`}>
                    <span className="flex items-center gap-2">
                      <input type="radio" name="departure" checked={d.id === departureId} onChange={() => setDepartureId(d.id)} />
                      <span>{departureText(d)}{d.state === 'GUARANTEED' ? `, ${DEPARTURE_STATE_LABEL.GUARANTEED}` : ''}</span>
                    </span>
                    <span className="text-on-surface-variant">{d.free > 0 ? `${d.free} boş yer` : 'Dolu'}</span>
                  </label>
                ))}
              </fieldset>
              {departure && (
                <>
                  <p className="text-sm text-on-surface-variant">
                    Yetişkin {formatTry(departure.priceAdult ?? tour.priceAdult)}
                    {(departure.priceChild ?? tour.priceChild) != null && tour.childMaxAge != null
                      ? `, ${tour.childMaxAge} yaşa kadar çocuk ${formatTry(departure.priceChild ?? tour.priceChild)}` : ''}
                  </p>
                  {travellers.map((t, i) => (
                    <TravellerForm key={i} i={i} t={t} all={travellers} departureDate={departure.date} errors={errors[i] ?? {}}
                      onChange={nt => setTravellers(list => list.map((x, k) => (k === i ? nt : x)))} />
                  ))}
                  <div className="flex flex-wrap gap-2">
                    <button type="button" disabled={travellers.length >= Math.min(20, departure.free)}
                      onClick={() => setTravellers(l => [...l, { ...EMPTY_TRAVELLER }])}
                      className="min-h-11 rounded-lg border border-outline-variant px-4 text-sm font-medium text-on-surface hover:bg-surface-container-low active:bg-surface-container disabled:opacity-50">
                      Katılımcı ekle
                    </button>
                    {travellers.length > 1 && (
                      <button type="button" onClick={() => setTravellers(l => l.slice(0, -1))}
                        className="min-h-11 rounded-lg px-4 text-sm font-medium text-primary hover:bg-surface-container-low active:bg-surface-container">
                        Son katılımcıyı çıkar
                      </button>
                    )}
                  </div>
                  {tour.singleSupplement != null && (
                    <div><label htmlFor="single" className={label}>Tek kişilik oda (oda başı {formatTry(tour.singleSupplement)} fark)</label>
                      <input id="single" type="number" min={0} max={travellers.length} className={input} value={singleRooms}
                        onChange={e => setSingleRooms(Math.max(0, Math.min(travellers.length, Number(e.target.value) || 0)))} /></div>
                  )}
                  <div className="grid gap-3">
                    <div><label htmlFor="phone" className={label}>İletişim telefonu</label>
                      <input id="phone" type="tel" autoComplete="tel" className={input} value={phone} onChange={e => setPhone(e.target.value)} /></div>
                    <div><label htmlFor="email" className={label}>E-posta</label>
                      <input id="email" type="email" autoComplete="email" className={input} value={contactEmail} onChange={e => setEmail(e.target.value)} /></div>
                    <FieldError text={contactError ?? undefined} />
                  </div>
                  {total != null && (
                    <p className="text-base text-on-surface">Toplam <span className="font-semibold">{formatTry(total)}</span>
                      <span className="block text-xs text-on-surface-variant">Vergiler dahil. Kesin tutar ödeme adımında gösterilir.</span></p>
                  )}
                  {error && <p role="alert" className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{error}</p>}
                  <button type="button" onClick={() => void buy()} disabled={buying || departure.free === 0}
                    className="min-h-11 w-full rounded-lg bg-primary px-5 text-sm font-semibold text-on-primary hover:bg-primary-hover active:bg-primary-pressed disabled:opacity-50">
                    {buying ? 'Ayrılıyor...' : 'Rezervasyon yap'}
                  </button>
                </>
              )}
            </>
          )}
        </aside>
      </div>
    </article>
  );
}
