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
import { useT } from '@/lib/i18n-context';
import { currentLoginUrl } from '@/lib/surface';
import {
  AGENCY_CANCEL_NOTE, DEPARTURE_STATE_LABEL, EMPTY_TRAVELLER, cancelTermsLabel, departurePrice, departureText, durationLabel,
  formatTry, needsGuardian, partyTotal, tourApi, tourErrorText, tourOrderRequest, tourPhotoSrc, validateTravellers,
  type PublicTour, type Translate, type Traveller, type TravellerErrors,
} from '@/lib/tours';

const input = 'mt-1 min-h-11 w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 text-sm text-on-surface';
const label = 'block text-xs text-on-surface-variant';

/** A tour error text, also "N. katılımcı: ..." from tourErrorText, through the translation keys. */
function tText(t: Translate, text: string): string {
  const m = /^(\d+)\. katılımcı: (.*)$/.exec(text);
  return m ? t('{n}. katılımcı: {text}', { n: m[1], text: t(m[2]) }) : t(text);
}

function FieldError({ text }: { text?: string }) {
  const { t } = useT();
  return text ? <p role="alert" className="mt-1 text-xs text-error">{t(text)}</p> : null;
}

function TravellerForm({ i, tr, all, departureDate, errors, onChange }: {
  i: number; tr: Traveller; all: Traveller[]; departureDate: string; errors: TravellerErrors; onChange: (t: Traveller) => void;
}) {
  const { t } = useT();
  const minor = !!tr.birthDate && needsGuardian(tr.birthDate, departureDate);
  const adults = all.map((x, k) => ({ x, k })).filter(({ x, k }) => k !== i && x.birthDate && !needsGuardian(x.birthDate, departureDate));
  const id = `tr-${i}`;
  return (
    <fieldset className="space-y-3 rounded-xl border border-outline-variant p-4">
      <legend className="px-1 text-sm font-semibold text-on-surface">{t('{n}. katılımcı', { n: i + 1 })}</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label htmlFor={`${id}-fn`} className={label}>{t('Ad')}</label>
          <input id={`${id}-fn`} className={input} autoComplete="given-name" value={tr.firstName} onChange={e => onChange({ ...tr, firstName: e.target.value })} />
          <FieldError text={errors.firstName} /></div>
        <div><label htmlFor={`${id}-ln`} className={label}>{t('Soyad')}</label>
          <input id={`${id}-ln`} className={input} autoComplete="family-name" value={tr.lastName} onChange={e => onChange({ ...tr, lastName: e.target.value })} />
          <FieldError text={errors.lastName} /></div>
        <div><label htmlFor={`${id}-it`} className={label}>{t('Kimlik türü')}</label>
          <select id={`${id}-it`} className={input} value={tr.identityType} onChange={e => onChange({ ...tr, identityType: e.target.value as Traveller['identityType'] })}>
            <option value="TCKN">{t('T.C. kimlik numarası')}</option>
            <option value="PASSPORT">{t('Pasaport')}</option>
          </select></div>
        <div><label htmlFor={`${id}-in`} className={label}>{tr.identityType === 'TCKN' ? t('T.C. kimlik numarası') : t('Pasaport numarası')}</label>
          <input id={`${id}-in`} className={input} inputMode={tr.identityType === 'TCKN' ? 'numeric' : 'text'} autoComplete="off"
            value={tr.identityNumber} onChange={e => onChange({ ...tr, identityNumber: e.target.value })} />
          <FieldError text={errors.identityNumber} /></div>
        {tr.identityType === 'PASSPORT' && (
          <div><label htmlFor={`${id}-na`} className={label}>{t('Uyruk (ülke kodu, örneğin DE)')}</label>
            <input id={`${id}-na`} className={input} maxLength={2} value={tr.nationality ?? ''} onChange={e => onChange({ ...tr, nationality: e.target.value })} />
            <FieldError text={errors.nationality} /></div>
        )}
        <div><label htmlFor={`${id}-bd`} className={label}>{t('Doğum tarihi')}</label>
          <input id={`${id}-bd`} type="date" className={input} value={tr.birthDate} onChange={e => onChange({ ...tr, birthDate: e.target.value })} />
          <FieldError text={errors.birthDate} /></div>
      </div>
      {minor && (
        <div className="space-y-3 rounded-lg bg-surface-container-low p-3">
          <p className="text-sm text-on-surface">{t('Bu katılımcı kalkış günü 18 yaşından küçük. Veli bilgisi gerekir.')}</p>
          {adults.length > 0 && (
            <div><label htmlFor={`${id}-go`} className={label}>{t('Veli')}</label>
              <select id={`${id}-go`} className={input} value={tr.guardianOf ?? ''}
                onChange={e => onChange({ ...tr, guardianOf: e.target.value === '' ? null : Number(e.target.value) })}>
                <option value="">{t('Başka bir kişi')}</option>
                {adults.map(({ x, k }) => <option key={k} value={k + 1}>{`${x.firstName} ${x.lastName}`.trim() || t('{n}. katılımcı', { n: k + 1 })}</option>)}
              </select>
              <FieldError text={errors.guardianOf} /></div>
          )}
          {tr.guardianOf == null && (
            <div><label htmlFor={`${id}-gn`} className={label}>{t('Veli adı soyadı')}</label>
              <input id={`${id}-gn`} className={input} value={tr.guardianName ?? ''} onChange={e => onChange({ ...tr, guardianName: e.target.value })} />
              <FieldError text={errors.guardianName} /></div>
          )}
          <div><label htmlFor={`${id}-gp`} className={label}>{t('Veli telefonu')}</label>
            <input id={`${id}-gp`} type="tel" className={input} placeholder="+90 532 000 00 00" value={tr.guardianPhone ?? ''}
              onChange={e => onChange({ ...tr, guardianPhone: e.target.value })} />
            <FieldError text={errors.guardianPhone} /></div>
        </div>
      )}
    </fieldset>
  );
}

export default function TourDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { t } = useT();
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
      .catch(e => setLoadError(e instanceof ApiError && e.status === 404 ? t('Bu tur yayında değil.') : connectionErrorText(e) ?? t('Tur yüklenemedi.')));
  }, [id, t]);

  const contactEmail = email ?? user?.email ?? '';

  const departure = tour?.departures.find(d => d.id === departureId) ?? null;
  const total = useMemo(() => (tour && departure
    ? partyTotal(departurePrice(tour, departure), travellers.map(x => x.birthDate), departure.date, singleRooms) : null),
  [tour, departure, travellers, singleRooms]);

  if (loadError) return <p role="alert" className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{loadError}</p>;
  if (!tour) return <p className="py-12 text-center text-sm text-on-surface-variant">{t('Tur yükleniyor...')}</p>;

  const photos = tour.photoUrls.map(tourPhotoSrc).filter((s): s is string => !!s);
  const today = new Date().toISOString().slice(0, 10);

  async function buy() {
    if (!tour || !departure) return;
    const e = validateTravellers(travellers, departure.date, today, { minAge: tour.minAge, maxAge: tour.maxAge });
    setErrors(e);
    const contactOk = /^\+?[0-9 ()-]{10,20}$/.test(phone.trim()) && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(contactEmail.trim());
    setContactError(contactOk ? null : 'Geçerli bir telefon numarası ve e-posta adresi yazın.');
    if (e.some(x => Object.keys(x).length > 0) || !contactOk) return;
    if (travellers.length > departure.free) { setError(t('Bu kalkışta {n} boş yer var.', { n: departure.free })); return; }
    if (authLoading) return;
    if (!user) { router.push(currentLoginUrl()); return; }
    setBuying(true);
    setError(null);
    try {
      const res = await tourApi.order(tourOrderRequest(departure.id, travellers, singleRooms, { phone, email: contactEmail }));
      router.push(`/orders?created=${encodeURIComponent(res.data.id)}`);
    } catch (err) {
      setError(err instanceof ApiError && err.code === 'COMMISSION_RATE_MISSING' ? t(err.message) : tText(t, tourErrorText(err, 'Rezervasyon yapılamadı.')));
    } finally {
      setBuying(false);
    }
  }

  const minAge = tour.minAge != null ? t('{n} yaş ve üzeri', { n: tour.minAge }) : '';
  const maxAge = tour.maxAge != null ? t('en çok {n} yaş', { n: tour.maxAge }) : '';

  return (
    <article className="space-y-space-lg">
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight text-on-surface lg:text-3xl">{tour.title}</h1>
        <p className="text-sm text-on-surface-variant">
          {t('{city} kalkışlı, {duration}', { city: tour.departureCity, duration: durationLabel(t, tour.days, tour.nights) })}{tour.places.length ? `, ${tour.places.join(', ')}` : ''}
        </p>
        <p className="text-sm text-on-surface-variant">
          {t('Düzenleyen:')} <span className="font-medium text-on-surface">{tour.agencyName}</span>
          {tour.tursabNumber && <>, {t('TÜRSAB belge no')} <span className="font-medium text-on-surface">{tour.tursabNumber}</span></>}
        </p>
      </header>

      {photos.length > 0 && (
        <figure className="space-y-2">
          {/* eslint-disable-next-line @next/next/no-img-element -- photos come from the API host */}
          <img src={photos[photo]} alt={t('{title}, fotoğraf {n}', { title: tour.title, n: photo + 1 })} className="aspect-[16/9] w-full rounded-xl object-cover" />
          {photos.length > 1 && (
            <div className="flex gap-2 overflow-x-auto" role="group" aria-label={t('Fotoğraflar')}>
              {photos.map((s, i) => (
                <button key={s} type="button" onClick={() => setPhoto(i)} aria-label={t('Fotoğraf {n}', { n: i + 1 })} aria-pressed={photo === i}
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
              <h2 id="plan-h" className="text-lg font-semibold text-on-surface">{t('Program')}</h2>
              <ol className="mt-2 space-y-3 border-l-2 border-outline-variant pl-4">
                {tour.plan.map(p => (
                  <li key={p.day}>
                    <p className="text-sm font-semibold text-on-surface">{t('{n}. gün: {title}', { n: p.day, title: p.title })}</p>
                    {p.text && <p className="mt-0.5 whitespace-pre-line text-sm text-on-surface-variant">{p.text}</p>}
                  </li>
                ))}
              </ol>
            </section>
          )}
          <section className="grid gap-4 sm:grid-cols-2">
            {tour.included.length > 0 && (
              <div><h2 className="text-base font-semibold text-on-surface">{t('Fiyata dahil')}</h2>
                <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-on-surface-variant">{tour.included.map(s => <li key={s}>{s}</li>)}</ul></div>
            )}
            {tour.excluded.length > 0 && (
              <div><h2 className="text-base font-semibold text-on-surface">{t('Fiyata dahil değil')}</h2>
                <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-on-surface-variant">{tour.excluded.map(s => <li key={s}>{s}</li>)}</ul></div>
            )}
          </section>
          <section className="space-y-1 text-sm text-on-surface-variant">
            <h2 className="text-base font-semibold text-on-surface">{t('Bilmeniz gerekenler')}</h2>
            {tour.meetingPoint && <p>{t('Buluşma noktası: {place}', { place: tour.meetingPoint })}</p>}
            {tour.languages && <p>{t('Rehberlik dili: {languages}', { languages: tour.languages })}</p>}
            {(minAge || maxAge) && <p>{t('Yaş sınırı: {limits}', { limits: [minAge, maxAge].filter(Boolean).join(', ') })}</p>}
            {tour.accessibilityNote && <p>{t('Erişilebilirlik: {note}', { note: tour.accessibilityNote })}</p>}
            <p>{cancelTermsLabel(t, tour.freeCancelDays)}</p>
            <p>{t(AGENCY_CANCEL_NOTE)}</p>
          </section>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start" aria-labelledby="book-h">
          <h2 id="book-h" className="text-lg font-semibold text-on-surface">{t('Rezervasyon')}</h2>
          {tour.departures.length === 0 ? (
            <p className="text-sm text-on-surface-variant">{t('Şu anda satışta kalkış tarihi yok.')}</p>
          ) : (
            <>
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium text-on-surface">{t('Kalkış tarihi')}</legend>
                {tour.departures.map(d => (
                  <label key={d.id} className={`flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm ${d.id === departureId ? 'border-primary bg-primary-container/20' : 'border-outline-variant'}`}>
                    <span className="flex items-center gap-2">
                      <input type="radio" name="departure" checked={d.id === departureId} onChange={() => setDepartureId(d.id)} />
                      <span>{departureText(d)}{d.state === 'GUARANTEED' ? `, ${t(DEPARTURE_STATE_LABEL.GUARANTEED)}` : ''}</span>
                    </span>
                    <span className="text-on-surface-variant">{d.free > 0 ? t('{n} boş yer', { n: d.free }) : t('Dolu')}</span>
                  </label>
                ))}
              </fieldset>
              {departure && (
                <>
                  <p className="text-sm text-on-surface-variant">
                    {t('Yetişkin {price}', { price: formatTry(departure.priceAdult ?? tour.priceAdult) })}
                    {(departure.priceChild ?? tour.priceChild) != null && tour.childMaxAge != null
                      ? `, ${t('{age} yaşa kadar çocuk {price}', { age: tour.childMaxAge, price: formatTry(departure.priceChild ?? tour.priceChild) })}` : ''}
                  </p>
                  {travellers.map((x, i) => (
                    <TravellerForm key={i} i={i} tr={x} all={travellers} departureDate={departure.date} errors={errors[i] ?? {}}
                      onChange={nt => setTravellers(list => list.map((y, k) => (k === i ? nt : y)))} />
                  ))}
                  <div className="flex flex-wrap gap-2">
                    <button type="button" disabled={travellers.length >= Math.min(20, departure.free)}
                      onClick={() => setTravellers(l => [...l, { ...EMPTY_TRAVELLER }])}
                      className="min-h-11 rounded-lg border border-outline-variant px-4 text-sm font-medium text-on-surface hover:bg-surface-container-low active:bg-surface-container disabled:opacity-50">
                      {t('Katılımcı ekle')}
                    </button>
                    {travellers.length > 1 && (
                      <button type="button" onClick={() => setTravellers(l => l.slice(0, -1))}
                        className="min-h-11 rounded-lg px-4 text-sm font-medium text-primary hover:bg-surface-container-low active:bg-surface-container">
                        {t('Son katılımcıyı çıkar')}
                      </button>
                    )}
                  </div>
                  {tour.singleSupplement != null && (
                    <div><label htmlFor="single" className={label}>{t('Tek kişilik oda (oda başı {price} fark)', { price: formatTry(tour.singleSupplement) })}</label>
                      <input id="single" type="number" min={0} max={travellers.length} className={input} value={singleRooms}
                        onChange={e => setSingleRooms(Math.max(0, Math.min(travellers.length, Number(e.target.value) || 0)))} /></div>
                  )}
                  <div className="grid gap-3">
                    <div><label htmlFor="phone" className={label}>{t('İletişim telefonu')}</label>
                      <input id="phone" type="tel" autoComplete="tel" className={input} value={phone} onChange={e => setPhone(e.target.value)} /></div>
                    <div><label htmlFor="email" className={label}>{t('E-posta')}</label>
                      <input id="email" type="email" autoComplete="email" className={input} value={contactEmail} onChange={e => setEmail(e.target.value)} /></div>
                    <FieldError text={contactError ?? undefined} />
                  </div>
                  {total != null && (
                    <p className="text-base text-on-surface">{t('Toplam')} <span className="font-semibold">{formatTry(total)}</span>
                      <span className="block text-xs text-on-surface-variant">{t('Vergiler dahil. Kesin tutar ödeme adımında gösterilir.')}</span></p>
                  )}
                  {error && <p role="alert" className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{error}</p>}
                  <button type="button" onClick={() => void buy()} disabled={buying || departure.free === 0}
                    className="min-h-11 w-full rounded-lg bg-primary px-5 text-sm font-semibold text-on-primary hover:bg-primary-hover active:bg-primary-pressed disabled:opacity-50">
                    {buying ? t('Ayrılıyor...') : t('Rezervasyon yap')}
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
