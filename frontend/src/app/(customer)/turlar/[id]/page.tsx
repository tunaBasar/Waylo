'use client';

/**
 * DECISIONS-3112 8.3 and 8.4 tour page: photos, program day by day, included and not included, rules, the agency's
 * name and TÜRSAB number, then the booking: departure, travellers (identity and birth date, guardian under 18),
 * single rooms, contact. The order is a package order with one TOUR item; price and dates come from the server hold.
 */
import { ShareSheet } from '@/components/ShareSheet';
import { use, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { DateField } from '@/components/calendar/DateField';
import { AddToCartButton, OUTLINE_BUTTON } from '@/components/AddToCartButton';
import { SaveTravellerCheck, TravellerChips, useSavedTravellers } from '@/components/TravellerChips';
import { ApproxForeign, LiraPrice } from '@/components/i18n/ForeignPrice';
import { useToast } from '@/components/Toast';
import { dropFormDraft, formDraftKey, formDraftUserChanged, saveFormDraft, takeFormDraft } from '@/lib/form-draft';
import { legalPath, PRIVACY_LINK_TEXT } from '@/lib/legal-texts';
import {
  afterOrderAction, cardChanged, fillCard, setPending, tourTravellerKey, usedElsewhere, SAVE_FAILED_TEXT, type Traveller as SavedTraveller,
} from '@/lib/travellers';
import { runAfterOrder } from '@/lib/travellers-api';
import { NATIONALITIES, filterNationalities } from '@/lib/identity';
import { ApiError, connectionErrorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { planGuestNames } from '@/lib/passenger-prefill';
import { useCartItems } from '../../plan/usePlan';
import { useT } from '@/lib/i18n-context';
import { usePageTitle } from '@/lib/use-page-title';
import { creditText } from '@/lib/hotel-media';
import { currentLoginUrl } from '@/lib/surface';
import { usePageShown } from '@/lib/use-page-shown';
import { departureMinimumLines } from '@/lib/tour-minimum';
import { COMPLAINT_ROUTE_TEXT, INSURANCE_SCOPE_TEXT, buyerFactLines, dayMealsText, insuranceLine, mealCounts, mealCountsText } from '@/lib/tour-trust';
import { SourceLanguageNote } from '@/components/i18n/SourceLanguageNote';
import { dayMonthYearText } from '@/lib/short-date';
import {
  AGENCY_CANCEL_NOTE, DEPARTURE_STATE_LABEL, EMPTY_TRAVELLER, TOUR_KVKK_NOTE, departurePrice, departureText, durationLabel,
  formatTry, freeCancelLabel, istanbulToday, needsGuardian, partyTotal, tourApi, tourCartItem, tourErrorText, tourOrderRequest, tourPhotoSrc,
  validateTravellers, type PublicTour, type Translate, type Traveller, type TravellerErrors,
} from '@/lib/tours';

const input = 'mt-1 min-h-11 w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 text-sm text-on-surface';
const label = 'block text-xs text-on-surface-variant';

/** Chip and "Yolcularıma kaydet" state of one traveller card (lib/travellers, D114). */
interface SaveState { chip: SavedTraveller | null; ticked: boolean }
const NO_SAVE: SaveState = { chip: null, ticked: false };
/** The card as lib/travellers sees it (nationality '' instead of null). */
const card = (x: Traveller) => ({ ...x, nationality: x.nationality ?? '' });

/** A guest's typed tour form kept through the sign-in (lib/form-draft: memory only, never storage, identities included). */
interface TourFormDraft {
  departureId: string | null; travellers: Traveller[]; saveState: SaveState[]; singleRooms: number; phone: string; email: string | null;
}

/** A tour error text, also "N. katılımcı: ..." from tourErrorText, through the translation keys. */
function tText(t: Translate, text: string): string {
  const m = /^(\d+)\. katılımcı: (.*)$/.exec(text);
  return m ? t('{n}. katılımcı: {text}', { n: m[1], text: t(m[2]) }) : t(text);
}

/** Message under a field, tied to it with aria-describedby (a11y sweep): not an alert, focus goes to the first wrong field. */
function FieldError({ id, text }: { id?: string; text?: string }) {
  const { t } = useT();
  return text ? <p id={id} className="mt-1 text-xs text-error">{t(text)}</p> : null;
}

/** Nationality as a searchable name list like the bus and flight forms (lib/identity NATIONALITIES); keeps the code. */
function NationalityInput({ id, code, onChange, invalid }: { id: string; code: string | null; onChange: (code: string) => void; invalid?: ReturnType<typeof invalidProps> }) {
  const { t, lang } = useT();
  const nameOf = (c: string | null) => { const n = NATIONALITIES.find(x => x.code === c); return n ? t(n.name) : ''; };
  const [query, setQuery] = useState(() => nameOf(code));
  return (
    <>
      <input id={id} {...invalid} className={input} list={`${id}-list`} placeholder={t('Uyruk ara')} autoComplete="off" value={query}
        onChange={e => {
          const q = e.target.value;
          const want = q.trim().toLocaleLowerCase(lang);
          const hit = NATIONALITIES.find(n => t(n.name).toLocaleLowerCase(lang) === want || n.name.toLocaleLowerCase('tr') === want);
          setQuery(q);
          onChange(hit ? hit.code : '');
        }} />
      <datalist id={`${id}-list`}>
        {(query ? filterNationalities(query, t) : NATIONALITIES).map(n => <option key={n.code} value={t(n.name)} />)}
      </datalist>
    </>
  );
}

/** aria props of a field with an optional error message id. */
const invalidProps = (id: string, text?: string | null) => (text ? { 'aria-invalid': true as const, 'aria-describedby': id } : {});

function TravellerForm({ i, tr, all, departureDate, errors, onChange, saved, save, onSave, usedIds }: {
  i: number; tr: Traveller; all: Traveller[]; departureDate: string; errors: TravellerErrors; onChange: (t: Traveller) => void;
  saved: SavedTraveller[] | null; save: SaveState; onSave: (s: SaveState) => void; usedIds: Set<string>;
}) {
  const { t } = useT();
  const minor = !!tr.birthDate && needsGuardian(tr.birthDate, departureDate);
  const adults = all.map((x, k) => ({ x, k })).filter(({ x, k }) => k !== i && x.birthDate && !needsGuardian(x.birthDate, departureDate));
  const id = `tr-${i}`;
  // s4 item 10: the guardian travels along and gave a phone, it is not asked again
  const chosen = tr.guardianOf != null ? all[tr.guardianOf - 1] : null;
  const guardianWithPhone = chosen && (chosen.phone ?? '').trim() && !(tr.guardianPhone ?? '').trim() ? chosen : null;
  return (
    <fieldset className="space-y-3 rounded-xl border border-outline-variant p-4">
      <legend className="px-1 text-sm font-semibold text-on-surface">{t('{n}. katılımcı', { n: i + 1 })}</legend>
      <TravellerChips travellers={saved} selectedId={save.chip?.id ?? null} disabledIds={usedIds} label={t('{n}. katılımcı', { n: i + 1 })}
        onPick={p => {
          if (save.chip?.id === p.id) { onSave(NO_SAVE); return; }
          const patch = fillCard(card(tr), p);
          onChange({ ...tr, ...patch, nationality: patch.nationality ? patch.nationality : (patch.identityType === 'TCKN' ? null : tr.nationality) } as Traveller);
          onSave({ chip: p, ticked: false });
        }} />
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label htmlFor={`${id}-fn`} className={label}>{t('Ad')}</label>
          <input id={`${id}-fn`} {...invalidProps(`${id}-fn-err`, errors.firstName)} className={input} autoComplete="given-name" value={tr.firstName} onChange={e => onChange({ ...tr, firstName: e.target.value })} />
          <FieldError id={`${id}-fn-err`} text={errors.firstName} /></div>
        <div><label htmlFor={`${id}-ln`} className={label}>{t('Soyad')}</label>
          <input id={`${id}-ln`} {...invalidProps(`${id}-ln-err`, errors.lastName)} className={input} autoComplete="family-name" value={tr.lastName} onChange={e => onChange({ ...tr, lastName: e.target.value })} />
          <FieldError id={`${id}-ln-err`} text={errors.lastName} /></div>
        <div><label htmlFor={`${id}-it`} className={label}>{t('Kimlik türü')}</label>
          <select id={`${id}-it`} className={input} value={tr.identityType} onChange={e => onChange({ ...tr, identityType: e.target.value as Traveller['identityType'] })}>
            <option value="TCKN">{t('T.C. kimlik numarası')}</option>
            <option value="PASSPORT">{t('Pasaport')}</option>
          </select></div>
        <div><label htmlFor={`${id}-in`} className={label}>{tr.identityType === 'TCKN' ? t('T.C. kimlik numarası') : t('Pasaport numarası')}</label>
          <input id={`${id}-in`} {...invalidProps(`${id}-in-err`, errors.identityNumber)} className={input} inputMode={tr.identityType === 'TCKN' ? 'numeric' : 'text'} autoComplete="off"
            value={tr.identityNumber} onChange={e => onChange({ ...tr, identityNumber: e.target.value })} />
          <FieldError id={`${id}-in-err`} text={errors.identityNumber} /></div>
        {tr.identityType === 'PASSPORT' && (
          <div><label htmlFor={`${id}-na`} className={label}>{t('Uyruk')}</label>
            <NationalityInput id={`${id}-na`} invalid={invalidProps(`${id}-na-err`, errors.nationality)} code={tr.nationality} onChange={code => onChange({ ...tr, nationality: code })} />
            <FieldError id={`${id}-na-err`} text={errors.nationality} /></div>
        )}
        <div><DateField kind="birth" id={`${id}-bd`} label={t('Doğum tarihi')} value={tr.birthDate} onChange={d => onChange({ ...tr, birthDate: d })}
            invalid={!!errors.birthDate} errorId={`${id}-bd-err`} />
          {errors.birthDate && <p id={`${id}-bd-err`} className="mt-1 text-xs text-error">{t(errors.birthDate)}</p>}</div>
      </div>
      {!!tr.birthDate && !minor && (
        <div><label htmlFor={`${id}-ph`} className={label}>{t('Cep telefonu (isteğe bağlı)')}</label>
          <input id={`${id}-ph`} type="tel" autoComplete="tel" className={input} placeholder="+90 532 000 00 00" value={tr.phone ?? ''}
            aria-invalid={errors.phone ? true : undefined} aria-describedby={errors.phone ? `${id}-ph-err ${id}-ph-hint` : `${id}-ph-hint`}
            onChange={e => onChange({ ...tr, phone: e.target.value })} />
          <p id={`${id}-ph-hint`} className="mt-1 text-xs text-on-surface-variant">{t('Tur günü rehber ve acente bu numarayla size ulaşır. Yalnız bu tur için kullanılır.')}</p>
          <FieldError id={`${id}-ph-err`} text={errors.phone} /></div>
      )}
      {minor && (
        <div className="space-y-3 rounded-lg bg-surface-container-low p-3">
          <p className="text-sm text-on-surface">{t('Bu katılımcı kalkış günü 18 yaşından küçük. Veli bilgisi gerekir.')}</p>
          {adults.length > 0 && (
            <div><label htmlFor={`${id}-go`} className={label}>{t('Veli')}</label>
              <select id={`${id}-go`} {...invalidProps(`${id}-go-err`, errors.guardianOf)} className={input} value={tr.guardianOf ?? ''}
                onChange={e => onChange({ ...tr, guardianOf: e.target.value === '' ? null : Number(e.target.value) })}>
                <option value="">{t('Başka bir kişi')}</option>
                {adults.map(({ x, k }) => <option key={k} value={k + 1}>{`${x.firstName} ${x.lastName}`.trim() || t('{n}. katılımcı', { n: k + 1 })}</option>)}
              </select>
              <FieldError id={`${id}-go-err`} text={errors.guardianOf} /></div>
          )}
          {tr.guardianOf == null && (
            <div><label htmlFor={`${id}-gn`} className={label}>{t('Veli adı soyadı')}</label>
              <input id={`${id}-gn`} {...invalidProps(`${id}-gn-err`, errors.guardianName)} className={input} value={tr.guardianName ?? ''} onChange={e => onChange({ ...tr, guardianName: e.target.value })} />
              <FieldError id={`${id}-gn-err`} text={errors.guardianName} /></div>
          )}
          {guardianWithPhone ? <p className="text-sm text-on-surface-variant">{t('Veli telefonu: {name} için yazdığınız numara.', { name: `${guardianWithPhone.firstName} ${guardianWithPhone.lastName}`.trim() })}</p> : (
          <div><label htmlFor={`${id}-gp`} className={label}>{t('Veli telefonu')}</label>
            <input id={`${id}-gp`} {...invalidProps(`${id}-gp-err`, errors.guardianPhone)} type="tel" className={input} placeholder="+90 532 000 00 00" value={tr.guardianPhone ?? ''}
              onChange={e => onChange({ ...tr, guardianPhone: e.target.value })} />
            <FieldError id={`${id}-gp-err`} text={errors.guardianPhone} /></div>
          )}
        </div>
      )}
      {saved && (!save.chip || cardChanged(card(tr), save.chip)) && (
        <SaveTravellerCheck mode={save.chip ? 'update' : 'save'} checked={save.ticked} label={t('{n}. katılımcı', { n: i + 1 })}
          onChange={on => onSave({ ...save, ticked: on })} />
      )}
    </fieldset>
  );
}

export default function TourDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { t, locale } = useT();
  const { user, loading: authLoading } = useAuth();
  const [tour, setTour] = useState<PublicTour | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [departureId, setDepartureId] = useState<string | null>(null);
  const [travellers, setTravellers] = useState<Traveller[]>([{ ...EMPTY_TRAVELLER }]);
  const cartNow = useCartItems();
  // TOUR-TRUST-CONTRACT 3: the single rooms are the adults ticked for one, so the names and the number never differ
  const singleRooms = travellers.filter(x => x.singleRoom).length;
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState<string | null>(null);
  const [errors, setErrors] = useState<TravellerErrors[]>([]);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [buying, setBuying] = useState(false);
  const [photo, setPhoto] = useState(0);
  const [saveState, setSaveState] = useState<SaveState[]>([]);
  // Back from the order: empty traveller fields, never the same booking a second time.
  const [ordered, setOrdered] = useState(false);
  usePageShown(() => {
    if (!ordered) return;
    setOrdered(false); setTravellers([{ ...EMPTY_TRAVELLER }]); setErrors([]); setSaveState([]); setError(null);
  });
  const saved = useSavedTravellers();
  const toast = useToast();
  const [brokenPhotos, setBrokenPhotos] = useState<Record<string, true>>({});
  usePageTitle(tour?.title);
  const stateAt = (k: number) => saveState[k] ?? NO_SAVE;
  const chipIds = travellers.map((_, k) => stateAt(k).chip?.id ?? null);

  useEffect(() => {
    tourApi.get(id)
      .then(r => { setTour(r.data); setDepartureId(r.data.departures[0]?.id ?? null); })
      .catch(e => setLoadError(e instanceof ApiError && e.status === 404 ? t('Bu tur yayında değil.') : connectionErrorText(e) ?? t('Tur yüklenemedi.')));
  }, [id, t]);

  const contactEmail = email ?? user?.email ?? '';

  // A guest's typed form survives the sign-in of both buttons (lib/form-draft, memory only).
  const draftKey = formDraftKey('tour', id, '');
  const userId = user ? String(user.id) : null;
  useEffect(() => { formDraftUserChanged(userId); }, [userId]);
  useEffect(() => {
    if (!tour || !userId) return;
    const d = takeFormDraft<TourFormDraft>(draftKey, userId);
    if (!d) return;
    /* eslint-disable react-hooks/set-state-in-effect */
    if (d.departureId && tour.departures.some(x => x.id === d.departureId)) setDepartureId(d.departureId);
    setTravellers(d.travellers); setSaveState(d.saveState); setPhone(d.phone); setEmail(d.email);
    /* eslint-enable react-hooks/set-state-in-effect */
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per loaded tour and user
  }, [tour, userId]);
  function keepDraft() {
    saveFormDraft(draftKey, { departureId, travellers, saveState, singleRooms, phone, email } satisfies TourFormDraft);
  }
  const afterOrder = () => travellers.map((x, k) => afterOrderAction(card(x), stateAt(k).chip, stateAt(k).ticked));

  const departure = tour?.departures.find(d => d.id === departureId) ?? null;
  const total = useMemo(() => (tour && departure
    ? partyTotal(departurePrice(tour, departure), travellers.map(x => x.birthDate), departure.date, singleRooms) : null),
  [tour, departure, travellers, singleRooms]);

  if (loadError) return <p role="alert" className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{loadError}</p>;
  if (!tour) return <p className="py-12 text-center text-sm text-on-surface-variant">{t('Tur yükleniyor...')}</p>;

  const shots = tour.photoUrls.map((u, k) => ({ src: tourPhotoSrc(u), credit: tour.photoCredits?.[k] ?? null }))
    .filter((x): x is { src: string; credit: string | null } => !!x.src);
  const photos = shots.map(x => x.src);
  const shown = photos[photo];
  // the price from which the tour starts and the next departure, shown under the title (live run 31.12)
  const fromPrice = tour.departures.length ? Math.min(...tour.departures.map(d => d.priceAdult ?? tour.priceAdult)) : null;
  const next = tour.departures[0] ?? null;
  const today = istanbulToday();

  /** Checks the form; true when it can be ordered or put into the cart. */
  function formOk(): boolean {
    if (!tour || !departure) return false;
    const e = validateTravellers(travellers, departure.date, today, { minAge: tour.minAge, maxAge: tour.maxAge });
    setErrors(e);
    const phoneOk = /^\+?[0-9 ()-]{10,20}$/.test(phone.trim());
    const emailOk = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(contactEmail.trim());
    setPhoneError(phoneOk ? null : 'Geçerli bir telefon numarası girin.');
    setEmailError(emailOk ? null : 'Geçerli bir e-posta adresi yazın.');
    const contactOk = phoneOk && emailOk;
    if (e.some(x => Object.keys(x).length > 0) || !contactOk) {
      // a11y sweep: the first wrong field gets the focus once the messages are drawn
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return false;
    }
    if (travellers.length > departure.free) { setError(t('Bu kalkışta {count} boş yer var.', { count: departure.free })); return false; }
    return true;
  }

  async function buy() {
    if (!tour || !departure || !formOk()) return;
    if (authLoading) return;
    if (!user) { keepDraft(); router.push(currentLoginUrl()); return; }
    setBuying(true);
    setError(null);
    try {
      const res = await tourApi.order(tourOrderRequest(departure.id, travellers, singleRooms, { phone, email: contactEmail }));
      dropFormDraft(draftKey);
      setOrdered(true);
      const actions = afterOrder();
      if (actions.some(a => a.kind !== 'none')) void runAfterOrder(actions).then(ok => { if (!ok) toast.info(SAVE_FAILED_TEXT); });
      router.push(`/orders?created=${encodeURIComponent(res.data.id)}`);
    } catch (err) {
      setError(err instanceof ApiError && err.code === 'COMMISSION_RATE_MISSING' ? t(err.message) : tText(t, tourErrorText(err, 'Rezervasyon yapılamadı.')));
    } finally {
      setBuying(false);
    }
  }

  const minAge = tour.minAge ? t('{n} yaş ve üzeri', { n: tour.minAge }) : ''; // D127: "0 yaş ve üzeri" says nothing
  const maxAge = tour.maxAge != null ? t('en çok {n} yaş', { n: tour.maxAge }) : '';

  return (
    <article className="space-y-space-lg">
      <div className="grid gap-space-lg lg:grid-cols-[1fr_380px]">
        <div className="space-y-space-md">
          <header className="space-y-2">
            <h1 className="text-2xl font-semibold tracking-tight text-on-surface lg:text-3xl">{tour.title}</h1>
            <ShareSheet testId="tour-share" data={() => ({ title: tour.title, text: tour.title, url: window.location.href })} />
            <SourceLanguageNote by="agency" />
            <p className="text-sm text-on-surface-variant">
              {t('{city} kalkışlı, {duration}', { city: tour.departureCity, duration: durationLabel(t, tour.days, tour.nights) })}{tour.places.length ? `, ${tour.places.join(', ')}` : ''}
            </p>
            <p className="text-sm text-on-surface-variant">
              {t('Düzenleyen:')} <span className="font-medium text-on-surface">{tour.agencyName}</span>
              {tour.tursabNumber && <>, {t('TÜRSAB belge no')} <span className="font-medium text-on-surface">{tour.tursabNumber}</span></>}
            </p>
            {fromPrice != null && (
              <p className="text-base text-on-surface" data-testid="tour-from-price">
                {t('Kişi başı en az {price}', { price: formatTry(fromPrice, locale) })} <ApproxForeign amount={fromPrice} />
              </p>
            )}
            {next && (
              <p className="text-sm text-on-surface-variant">
                {t('En yakın kalkış: {date}', { date: departureText(next, locale) })}, {next.free > 0 ? t('{count} boş yer', { count: next.free }) : t('Dolu')}
              </p>
            )}
            {tour.departures.length > 0 && (
              <a href="#tour-booking" className="inline-flex min-h-11 items-center rounded-lg bg-primary px-4 text-sm font-semibold text-on-primary lg:hidden">
                {t('Tarih ve katılımcı seçin')}
              </a>
            )}
          </header>
          {shown && (
            <figure className="space-y-2">
              {brokenPhotos[shown]
                ? <div className="flex h-56 w-full items-center justify-center rounded-xl bg-surface-container lg:h-[420px]" aria-hidden="true">
                    <span aria-hidden="true" className="material-symbols-outlined text-[40px] text-on-surface-variant">tour</span>
                  </div>
                /* eslint-disable-next-line @next/next/no-img-element -- photos come from the API host */
                : <img src={shown} alt={t('{title}, fotoğraf {n}', { title: tour.title, n: photo + 1 })} onError={() => setBrokenPhotos(b => ({ ...b, [shown]: true }))}
                    className="max-h-[420px] w-full rounded-xl object-cover" />}
              {!brokenPhotos[shown] && creditText(shots[photo]?.credit, t) && (
                <figcaption className="text-xs text-on-surface-variant" data-testid="tour-photo-credit">{creditText(shots[photo]?.credit, t)}</figcaption>
              )}
              {photos.length > 1 && (
                <div className="flex gap-2 overflow-x-auto" role="group" aria-label={t('Fotoğraflar')}>
                  {photos.map((s, i) => (
                    <button key={s} type="button" onClick={() => setPhoto(i)} aria-label={t('Fotoğraf {n}', { n: i + 1 })} aria-pressed={photo === i}
                      className={`flex h-14 w-20 shrink-0 items-center justify-center overflow-hidden rounded-lg border-2 bg-surface-container ${photo === i ? 'border-primary' : 'border-transparent'}`}>
                      {brokenPhotos[s]
                        ? <span aria-hidden="true" className="material-symbols-outlined text-[20px] text-on-surface-variant">tour</span>
                        /* eslint-disable-next-line @next/next/no-img-element -- thumbnail */
                        : <img src={s} alt="" onError={() => setBrokenPhotos(b => ({ ...b, [s]: true }))} className="h-full w-full object-cover" />}
                    </button>
                  ))}
                </div>
              )}
            </figure>
          )}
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
                    {dayMealsText(t, p) && <p className="mt-0.5 text-sm text-on-surface-variant" data-testid="plan-meals">{dayMealsText(t, p)}</p>}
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
            {/* y7 #11: our own bus search to the departure city on the departure day, nothing invented */}
            {(departure ?? tour.departures[0]) && (
              <Link data-testid="tour-get-there" className="flex min-h-11 w-fit items-center font-semibold text-primary underline"
                href={`/bus?${new URLSearchParams({ to: tour.departureCity, date: (departure ?? tour.departures[0]).date }).toString()}`}>
                {t('Buluşma yerine nasıl giderim? {city} otobüslerine bakın', { city: tour.departureCity })}
              </Link>
            )}
            {tour.languages && <p>{t('Rehberlik dili: {languages}', { languages: tour.languages })}</p>}
            {(minAge || maxAge) && <p>{t('Yaş sınırı: {limits}', { limits: [minAge, maxAge].filter(Boolean).join(', ') })}</p>}
            {tour.accessibilityNote && <p>{t('Erişilebilirlik: {note}', { note: tour.accessibilityNote })}</p>}
            <p>{freeCancelLabel(t, departure?.freeCancelUntil, tour.freeCancelDays)}</p>
            <p>{t(AGENCY_CANCEL_NOTE)}</p>
            {insuranceLine(t, tour.insurance) && (
              <p data-testid="tour-insurance">{insuranceLine(t, tour.insurance)}. {t(INSURANCE_SCOPE_TEXT)}</p>
            )}
            <p>{mealCountsText(t, mealCounts(tour.plan))}</p>
            {buyerFactLines(t, tour.facts, (departure ?? tour.departures[0])?.capacity, tour.nights).map(line => <p key={line} data-testid="tour-fact">{line}</p>)}
            <p>{t(COMPLAINT_ROUTE_TEXT)}</p>
          </section>
        </div>

        <aside id="tour-booking" className="scroll-mt-24 space-y-4 lg:sticky lg:top-24 lg:self-start" aria-labelledby="book-h">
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
                      <span>{departureText(d, locale)}{d.state === 'GUARANTEED' ? `, ${t(DEPARTURE_STATE_LABEL.GUARANTEED)}` : ''}{d.freeCancelUntil && d.freeCancelUntil < today ? <span className="font-semibold text-error" data-testid="departure-no-free-cancel">, {t('ücretsiz iptal artık yok')}</span> : null}</span>
                    </span>
                      <span className="text-on-surface-variant"><span className="sr-only">, </span>{d.free > 0 ? t('{count} boş yer', { count: d.free }) : t('Dolu')}</span>
                  </label>
                ))}
              </fieldset>
              {departure && (
                <>
                  {/* the choice already says "Kesin hareket" for a certain departure: not twice (D127) */}
                  {(departure.state === 'GUARANTEED' ? [] : departureMinimumLines(departure, t, d => dayMonthYearText(d, locale))).map(line => (
                    <p key={line} className="text-sm text-on-surface-variant" data-testid="departure-minimum">{line}</p>
                  ))}
                  <p className="text-sm text-on-surface-variant">
                    {t('Yetişkin {price}', { price: formatTry(departure.priceAdult ?? tour.priceAdult, locale) })}
                    {(departure.priceChild ?? tour.priceChild) != null && tour.childMaxAge != null
                      ? `, ${t('{age} yaş ve altı çocuk (kalkış günündeki yaş) {price}', { age: tour.childMaxAge, price: formatTry(departure.priceChild ?? tour.priceChild, locale) })}` : ''}
                  </p>
                  {travellers.map((x, i) => (
                    <TravellerForm key={i} i={i} tr={x} all={travellers} departureDate={departure.date} errors={errors[i] ?? {}}
                      onChange={nt => setTravellers(list => list.map((y, k) => (k === i ? nt : y)))}
                      saved={saved} save={stateAt(i)} usedIds={usedElsewhere(chipIds, i)}
                      onSave={st => setSaveState(list => { const next = [...list]; next[i] = st; return next; })} />
                  ))}
                  <div className="flex flex-wrap gap-2">
                    <button type="button" disabled={travellers.length >= Math.min(20, departure.free)}
                      onClick={() => setTravellers(l => {
                        // i2: participant 2.. take the further guests typed on the hotel page of the same plan (names only)
                        const g = planGuestNames(cartNow, user)[l.length - 1];
                        return [...l, { ...EMPTY_TRAVELLER, ...(g ? { firstName: g.firstName, lastName: g.lastName } : {}) }];
                      })}
                      className="min-h-11 rounded-lg border border-outline-variant px-4 text-sm font-medium text-on-surface hover:bg-surface-container-low active:bg-surface-container disabled:opacity-50">
                      {t('Katılımcı ekle')}
                    </button>
                    {travellers.length > 1 && (
                      <button type="button" onClick={() => { setTravellers(l => l.slice(0, -1)); setSaveState(l => l.slice(0, travellers.length - 1)); }}
                        className="min-h-11 rounded-lg px-4 text-sm font-medium text-primary hover:bg-surface-container-low active:bg-surface-container">
                        {t('Son katılımcıyı çıkar')}
                      </button>
                    )}
                  </div>
                  {tour.singleSupplement != null && (
                    <fieldset className="space-y-1" data-testid="single-rooms">
                      <legend className={label}>{t('Tek kişilik oda (oda başı {price} fark)', { price: formatTry(tour.singleSupplement, locale) })}</legend>
                      <p className="text-xs text-on-surface-variant">{t('İşaretlemediğiniz katılımcılar iki kişilik odada kalır.')}</p>
                      {travellers.map((x, i) => (x.birthDate && needsGuardian(x.birthDate, departure.date) ? null : (
                        <label key={i} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-on-surface">
                          <input type="checkbox" checked={!!x.singleRoom} onChange={e => {
                            setTravellers(travellers.map((y, k) => (k === i ? { ...y, singleRoom: e.target.checked } : y)));
                          }} />
                          {t('{name} tek kişilik odada kalır', { name: `${x.firstName} ${x.lastName}`.trim() || t('{n}. katılımcı', { n: i + 1 }) })}
                        </label>
                      )))}
                    </fieldset>
                  )}
                  <div className="grid gap-3">
                    <div><label htmlFor="phone" className={label}>{t('İletişim telefonu')}</label>
                      <input id="phone" type="tel" autoComplete="tel" {...invalidProps('phone-err', phoneError)} className={input} value={phone} onChange={e => setPhone(e.target.value)} />
                      <FieldError id="phone-err" text={phoneError ?? undefined} /></div>
                    <div><label htmlFor="email" className={label}>{t('E-posta')}</label>
                      <input id="email" type="email" autoComplete="email" {...invalidProps('email-err', emailError)} className={input} value={contactEmail} onChange={e => setEmail(e.target.value)} />
                      <FieldError id="email-err" text={emailError ?? undefined} /></div>
                  </div>
                  <p className="text-sm text-on-surface" data-testid="tour-cancel-rule">{freeCancelLabel(t, departure.freeCancelUntil, tour.freeCancelDays)}</p>
                  {total != null && (
                    <p className="text-base text-on-surface">{t('Toplam')} <LiraPrice amount={total}><span className="font-semibold">{formatTry(total, locale)}</span></LiraPrice>
                      <span className="block text-xs text-on-surface-variant">{t('Vergiler dahil. Kesin tutar ödeme adımında gösterilir.')}</span></p>
                  )}
                  <p className="text-xs text-on-surface-variant" data-testid="tour-kvkk-note">
                    {t(TOUR_KVKK_NOTE)}{' '}
                    <Link href={legalPath('gizlilik')} target="_blank" className="flex min-h-11 w-fit items-center font-semibold text-primary underline">{t(PRIVACY_LINK_TEXT)}</Link>
                  </p>
                  {error && <p role="alert" className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{error}</p>}
                  <div className="grid gap-2">
                    <AddToCartButton label={t('Sepete ekle')} disabled={buying || departure.free === 0} onGuest={keepDraft}
                      build={() => (formOk() ? tourCartItem(tour, departure, travellers, singleRooms, { phone, email: contactEmail }, total) : null)}
                      onAdded={() => {
                        afterOrder().forEach((a, k) => setPending(tourTravellerKey(departure.id, k), a));
                        dropFormDraft(draftKey);
                      }} />
                    <button type="button" onClick={() => void buy()} disabled={buying || departure.free === 0} className={`${OUTLINE_BUTTON} w-full`}>
                      {buying ? t('Ayrılıyor...') : t('Rezervasyon yap')}
                    </button>
                  </div>
                </>
              )}
            </>
          )}
        </aside>
      </div>
    </article>
  );
}
