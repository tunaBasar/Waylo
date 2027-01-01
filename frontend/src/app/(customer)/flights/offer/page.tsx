'use client';

import { AddToCartButton, OUTLINE_BUTTON, PRIMARY_BUTTON } from '@/components/AddToCartButton';
import { firstInvalid } from '@/lib/native-validity';
import { nextAfterAdd } from '@/lib/cart-add';
import { currentLoginUrl } from '@/lib/surface';
import { usePageShown } from '@/lib/use-page-shown';
import { dropFormDraft, formDraftKey, formDraftUserChanged, saveFormDraft, takeFormDraft } from '@/lib/form-draft';
import { FormEvent, Suspense, useId, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { passengerPrefill, planGuestNames, shownValue } from '@/lib/passenger-prefill';
import { ApiError } from '@/lib/api';
import {
  DUPLICATE_IDENTITY_MESSAGE, flightCartLabel, flightErrorMessage, formatCountdown, getAllSeats, getFlightOffer, getOfferExtras, getOfferSeatMap,
  findFlightAgain, ownFlightOffer, groupTotalText, isValidPassengerName, mustSearchAgain, type FlightAgain, parseAdults, postDuffelGroupOrder, postFlightGroupOrder, postFlightOrder, secondsLeft,
  seatsForCabin, seatsUpToPrice, orderFailText, priceNoteText, withServiceFee,
} from '@/lib/flight';
import type { AvailableSeat, FlightOffer, FlightPassengerInput } from '@/lib/flight';
import {
  NATIONALITIES, duplicateIdentityIndex, filterNationalities, identityError, identityPayload, type IdentityType,
} from '@/lib/identity';
import { istanbulDay } from '@/lib/plan';
import { cartWhen } from '@/lib/trip-timeline';
import { useCartItems, usePlan } from '../../plan/usePlan';
import type { CartItem } from '@/lib/cart';
import { ADD_AND_PICK_RETURN_TEXT, ONLY_OUTBOUND_BUY_TEXT, onlyOutboundText, pendingReturnOf, returnLegInCart } from '@/lib/flight-round';
import { PromoCodeField } from '@/components/PromoCodeField';
import { OfferSeatMapSection, SeatMap } from '@/components/flights/SeatMap';
import { dropBarredExitSeats, exitRowBarred, exitSeatKeys, seatsForPassengers, seatsLineText, seatsRequest, seatsTotal, type ChosenOfferSeat, type OfferSeatMap } from '@/lib/seat-map';
import {
  bagsLineText, bagsRequest, bagsTotal, cabinText, duffelPassengersPayload, keepOfferedBags, passengerTitle, type ChosenBag, type OfferBag,
} from '@/lib/flight-extras';
import { BagsSection } from '@/components/flights/BagsSection';
import { normalizePromoCode, promoErrorMessage, serviceFeeApi } from '@/lib/pricing';
import { carrierAgentLines, effectiveFee, joinSentences, SERVICE_FEE_NOT_REFUNDED, SERVICE_FEE_TOTAL_LABEL, serviceFeeLabel, serviceFeeTotal } from '@/lib/service-fee';
import { durationText, travelMinutes } from '@/lib/travel-time';
import { platformPolicyText } from '@/lib/cancellation';
import { usePlatformPolicies } from '@/lib/use-platform-policies';
import { DuffelCardHead, DuffelCardRules, offerMiddleText } from '@/components/DuffelOfferParts';
import {
  AIRLINE_RULES_NOTICE_AFTER, AIRLINE_RULES_NOTICE_BEFORE, AIRLINE_RULES_NOTICE_LINK, duffelPassengerError, duffelPassengerPayload, emptyDuffelPassenger,
  fxNote, GENDER_LABEL, isDuffelOffer, KVKK_LINK_TEXT, KVKK_TRANSFER_TEXT, needsField, normalizePhone, PASSPORT_VALIDITY_NOTE, PRIVACY_PATH, ticketNameText,
  type DuffelPassengerInput, type PassengerGender,
} from '@/lib/flight-duffel';
import {
  defaultInfantOf, isMixedParty, LAP_ADULT_LABEL, lapAdultChoices, partyForText, partyFromParams, partyText, passengerTypes, seatedCount,
  typedBirthDateError, typedPassengerTitle, typedPassengersPayload, ageToType, partyAges, withPassenger, type PassengerType,
} from '@/lib/flight-party';
import { SaveTravellerCheck, TravellerChips, useSavedTravellers } from '@/components/TravellerChips';
import { useToast } from '@/components/Toast';
import { FormError, useFormError } from '@/lib/form-errors';
import { OPEN_ORDERS_LINK_TEXT, openOrdersText } from '@/lib/open-orders';
import {
  afterOrderAction, cardChanged, fillCard, flightPassengerKey, setPending, travellersForCard, usedElsewhere, SAVE_FAILED_TEXT,
  type CardFields, type Traveller,
} from '@/lib/travellers';
import { runAfterOrder } from '@/lib/travellers-api';
import { LegalNotice } from '@/components/legal/LegalNotice';
import { FLIGHT_NEED_TEXT } from '@/lib/special-requests';
import { useT } from '@/lib/i18n-context';
import { fareBreakdownLines, partyCounts } from '@/lib/flight-child-fare';
import { arrOf, depOf, flightWallClock } from '@/lib/flight-time';
import { againStep, OwnOffers } from '@/lib/flight-own';
import { airportCity } from '@/lib/places';

// the local date and time of the airport as the offer writes it (the day is read from the text, UTC noon keeps it)
const dateTime = (iso: string, locale = 'tr-TR') => {
  const at = flightWallClock(iso);
  if (!at) return iso;
  return `${new Date(`${at.day}T12:00:00Z`).toLocaleDateString(locale, { timeZone: 'UTC', dateStyle: 'medium' })} ${at.clock}`;
};
const moneyIn = (locale: string) => (v: number, currency: string) => new Intl.NumberFormat(locale, { style: 'currency', currency, currencyDisplay: 'narrowSymbol' }).format(v);
const NAME_ERROR = 'Ad ve soyad yalnızca harf içermeli, kimlikteki gibi yazın.';
const FOCUS = 'outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface';

/** "Kucağında seyahat edeceği yetişkin" (FLIGHT-CHILDREN-CONTRACT 5): one radio per adult without an infant, plus this infant's own adult. */
function LapAdultPicker({ choices, value, onPick }: { choices: number[]; value: number; onPick: (adult: number) => void }) {
  const { t } = useT();
  return (
    <div role="radiogroup" aria-label={t(LAP_ADULT_LABEL)} className="md:col-span-2" data-testid="lap-adult">
      <span className="mb-1 block text-xs font-medium text-on-surface-variant">{t(LAP_ADULT_LABEL)}</span>
      <div className="flex flex-wrap gap-2">
        {choices.map(a => {
          const on = a === value;
          return (
            <button key={a} type="button" role="radio" aria-checked={on} onClick={() => onPick(a)}
              className={`min-h-10 rounded-lg border px-4 text-sm font-medium transition active:scale-[0.98] ${FOCUS} ${on ? 'border-primary bg-primary text-on-primary' : 'border-outline-variant bg-surface-container text-on-surface hover:bg-surface-container-high'}`}>
              {passengerTitle(a, t)}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Form state of one passenger. Names are null until edited (passenger 1 shows the account prefill meanwhile). Identity values are personal data: component state only, never persisted. */
interface Pax {
  first: string | null;
  last: string | null;
  identityType: IdentityType;
  identityNumber: string;
  nationality: string;
  nationalityQuery: string;
  seat: string;
  /** D115: birth date of a child or infant on an INTERNAL offer (yyyy-mm-dd). */
  birth: string;
}
const EMPTY_PAX: Pax = { first: null, last: null, identityType: 'TCKN', identityNumber: '', nationality: '', nationalityQuery: '', seat: '', birth: '' };

/** i2-4 point 7: Waylo Air issues its tickets with the passenger's identity number; airlines sold through Duffel ask for what they need. */
const IDENTITY_WHY_TEXT = 'Waylo Air biletini yolcunun kimlik numarasıyla düzenler: T.C. vatandaşları T.C. kimlik numarasını, diğer yolcular pasaport numarasını yazar. Başka havayolları yalnız kendi istediği bilgileri sorar, bu yüzden bir uçuşta istenip diğerinde istenmeyebilir.';

function PassengerCard({ index, pax, firstName, lastName, onChange, title, type, departureDay, lap, submitted, age }: {
  /** The form failed to submit: empty or wrong fields are marked aria-invalid so the error can move the focus there. */
  submitted?: boolean;
  index: number; pax: Pax; firstName: string; lastName: string;
  onChange: (patch: Partial<Pax>) => void;
  /** D115: "3. yolcu · Çocuk" for mixed parties; children and infants also give a birth date. */
  title: string; type: PassengerType; departureDay: string; lap?: ReactNode;
  /** PERSONA-FIXES-CONTRACT 7.5: the age typed in the search (children and infants). */
  age?: number | null;
}) {
  const uid = useId();
  const { t } = useT();
  const idRaw = pax.identityNumber.trim() || submitted ? identityError(pax) : null;
  const idErr = idRaw ? t(idRaw) : null;
  const birthErr = type !== 'ADULT' && (pax.birth || submitted) ? typedBirthDateError(type, pax.birth, departureDay, { index, age: age ?? null }, t) : null;
  const firstBad = submitted && !isValidPassengerName(firstName) ? true : undefined;
  const lastBad = submitted && !isValidPassengerName(lastName) ? true : undefined;
  return (
    <fieldset className="grid gap-3 rounded-lg border border-outline-variant p-3 md:grid-cols-2">
      <legend className="px-1 text-sm font-semibold text-on-surface">{title}</legend>
      {/* i2-4 point 7: why this flight asks for an identity number and another may not */}
      {index === 0 && <p className="md:col-span-2 text-xs text-on-surface-variant" data-testid="identity-why">{t(IDENTITY_WHY_TEXT)}</p>}
      <div>
        <label htmlFor={`${uid}-first`} className="mb-1 block text-xs font-medium text-on-surface-variant">{t('Ad (kimlikteki gibi)')}</label>
        <input id={`${uid}-first`} value={firstName} onChange={e => onChange({ first: e.target.value })} maxLength={80} required aria-invalid={firstBad} className="w-full rounded-lg bg-surface-container px-3 py-2 text-sm" />
      </div>
      <div>
        <label htmlFor={`${uid}-last`} className="mb-1 block text-xs font-medium text-on-surface-variant">{t('Soyad (kimlikteki gibi)')}</label>
        <input id={`${uid}-last`} value={lastName} onChange={e => onChange({ last: e.target.value })} maxLength={80} required aria-invalid={lastBad} className="w-full rounded-lg bg-surface-container px-3 py-2 text-sm" />
      </div>
      <div className="md:col-span-2">
        <div className="flex flex-wrap items-center gap-2">
          {pax.identityType === 'TCKN' ? (
            <>
              <label htmlFor={`${uid}-id`} className="sr-only">{t('{number}. yolcu T.C. Kimlik No', { number: index + 1 })}</label>
              <input id={`${uid}-id`} value={pax.identityNumber} inputMode="numeric" autoComplete="off" maxLength={11} placeholder={t('T.C. Kimlik No')}
                aria-invalid={idErr ? true : undefined} aria-describedby={idErr ? `${uid}-id-err` : undefined}
                onChange={e => onChange({ identityNumber: e.target.value.replace(/\D/g, '') })}
                className="min-w-[160px] rounded-lg bg-surface-container px-3 py-2 text-sm" />
            </>
          ) : (
            <>
              <label htmlFor={`${uid}-id`} className="sr-only">{t('{number}. yolcu Pasaport No', { number: index + 1 })}</label>
              <input id={`${uid}-id`} value={pax.identityNumber} autoComplete="off" maxLength={20} placeholder={t('Pasaport No')}
                aria-invalid={idErr ? true : undefined} aria-describedby={idErr ? `${uid}-id-err` : undefined}
                onChange={e => onChange({ identityNumber: e.target.value })}
                className="min-w-[140px] rounded-lg bg-surface-container px-3 py-2 text-sm" />
              <label htmlFor={`${uid}-nat`} className="sr-only">{t('{number}. yolcu Uyruk', { number: index + 1 })}</label>
              <input id={`${uid}-nat`} value={pax.nationalityQuery} list={`${uid}-natlist`} placeholder={t('Uyruk ara')} autoComplete="off"
                onChange={e => {
                  const q = e.target.value;
                  const hit = filterNationalities(q).find(n => n.name.toLocaleLowerCase('en') === q.trim().toLocaleLowerCase('en'));
                  onChange({ nationalityQuery: q, nationality: hit ? hit.code : '' });
                }}
                className="min-w-[160px] rounded-lg bg-surface-container px-3 py-2 text-sm" />
              <datalist id={`${uid}-natlist`}>
                {(pax.nationalityQuery ? filterNationalities(pax.nationalityQuery) : NATIONALITIES).map(n => <option key={n.code} value={n.name} />)}
              </datalist>
            </>
          )}
          <label htmlFor={`${uid}-foreign`} className="flex items-center gap-1 text-xs text-on-surface-variant">
            <input id={`${uid}-foreign`} type="checkbox" checked={pax.identityType === 'PASSPORT'}
              onChange={e => onChange({ identityType: e.target.checked ? 'PASSPORT' : 'TCKN', identityNumber: '', nationality: '', nationalityQuery: '' })} />
            {t('T.C. vatandaşı değilim')}
          </label>
        </div>
        {idErr && <p id={`${uid}-id-err`} className="mt-1 text-xs text-error">{idErr}</p>}
      </div>
      {type !== 'ADULT' && (
        <div>
          <label htmlFor={`${uid}-birth`} className="mb-1 block text-xs font-medium text-on-surface-variant">{t('Doğum tarihi')}</label>
          <input id={`${uid}-birth`} type="date" value={pax.birth} max={departureDay} aria-required="true" onChange={e => onChange({ birth: e.target.value })}
            aria-invalid={birthErr ? true : undefined} aria-describedby={birthErr ? `${uid}-birth-err` : undefined}
            className="w-full rounded-lg bg-surface-container px-3 py-2 text-sm" />
          {birthErr && <p id={`${uid}-birth-err`} className="mt-1 text-xs text-error">{birthErr}</p>}
        </div>
      )}
      {lap}
    </fieldset>
  );
}

/** Notices every Duffel offer shows before payment: airline fare rules and Conditions of Carriage, KVKK transfer. */
function DuffelNotices({ offer }: { offer: FlightOffer }) {
  const { t } = useT();
  return (
    <div className="space-y-1 text-sm text-on-surface-variant" data-testid="duffel-notices">
      <p data-testid="duffel-rules-notice">
        {t(AIRLINE_RULES_NOTICE_BEFORE)}
        {offer.conditionsOfCarriageUrl
          ? <a href={offer.conditionsOfCarriageUrl} target="_blank" rel="noopener noreferrer" className="text-primary underline">{t(AIRLINE_RULES_NOTICE_LINK)}</a>
          : t(AIRLINE_RULES_NOTICE_LINK)}
        {t(AIRLINE_RULES_NOTICE_AFTER)}
      </p>
      <p data-testid="duffel-kvkk">{t(KVKK_TRANSFER_TEXT)} <Link href={PRIVACY_PATH} className="text-primary underline">{t(KVKK_LINK_TEXT)}</Link></p>
      <LegalNotice kind="guest" />
    </div>
  );
}

/** Segments of a Duffel offer: one row per flight with carrier, number, airports and times. */
function DuffelSegments({ offer }: { offer: FlightOffer }) {
  const { t, locale } = useT();
  const segments = offer.segments ?? [];
  if (segments.length === 0) return null;
  return (
    <ul className="mt-2 space-y-1 text-xs text-on-surface" data-testid="duffel-segments">
      {segments.map(s => (
        <li key={`${s.flightNumber}-${s.departureTime}`}>
          {s.carrierName ? `${s.carrierName} ` : ''}{s.flightNumber}: {s.departureAirport} {dateTime(s.departureLocal || s.departureTime, locale)} - {s.arrivalAirport} {dateTime(s.arrivalLocal || s.arrivalTime, locale)}
          {s.operatingCarrierName && s.operatingCarrierName !== s.carrierName ? ` ${t('(uçuşu {operatingCarrierName} yapar)', { operatingCarrierName: s.operatingCarrierName })}` : ''}
        </li>
      ))}
    </ul>
  );
}

/**
 * Passenger form of a Duffel offer: name as on the ID, title, birth date and, when asked, the passport. The lead passenger
 * (index 0) also gives the e-mail and phone once for everyone (DUFFEL-PASSENGERS-BAGS-CONTRACT 3, 4).
 */
function DuffelPassengerCard({ index, count, first, last, dp, fields, departureDay, onNames, onChange, type, lap, submitted, age }: {
  submitted?: boolean;
  index: number; count: number; first: string; last: string; dp: DuffelPassengerInput; fields: string[] | null | undefined; departureDay: string;
  onNames: (patch: { first?: string; last?: string }) => void; onChange: (patch: Partial<DuffelPassengerInput>) => void;
  /** D115: set for mixed parties ("4. yolcu · Bebek"); the infant card gets its lap adult choice. */
  type?: PassengerType; lap?: ReactNode;
  /** PERSONA-FIXES-CONTRACT 7.5: the age typed in the search (children and infants). */
  age?: number | null;
}) {
  const uid = useId();
  const { t } = useT();
  const input = 'w-full rounded-lg bg-surface-container px-3 py-2 text-sm';
  const label = 'mb-1 block text-xs font-medium text-on-surface-variant';
  const nameLine = ticketNameText(first, last, t);
  const lead = index === 0;
  const who = type ? typedPassengerTitle(index, type, age, t) : count > 1 ? passengerTitle(index, t) : t('Yolcu');
  return (
    <fieldset className="grid gap-3 rounded-lg border border-outline-variant p-3 md:grid-cols-2" data-testid="duffel-passenger">
      <legend className="px-1 text-sm font-semibold text-on-surface">{who}</legend>
      <div>
        <label htmlFor={`${uid}-first`} className={label}>{t('Ad (kimlikteki gibi)')}</label>
        <input id={`${uid}-first`} value={first} onChange={e => onNames({ first: e.target.value })} maxLength={80} required aria-invalid={submitted && !isValidPassengerName(first) ? true : undefined} className={input} />
      </div>
      <div>
        <label htmlFor={`${uid}-last`} className={label}>{t('Soyad (kimlikteki gibi)')}</label>
        <input id={`${uid}-last`} value={last} onChange={e => onNames({ last: e.target.value })} maxLength={80} required aria-invalid={submitted && !isValidPassengerName(last) ? true : undefined} className={input} />
      </div>
      {nameLine && <p className="text-xs text-on-surface-variant md:col-span-2" data-testid="ticket-name">{nameLine}</p>}
      <div role="radiogroup" aria-label={count > 1 ? t('{who}, unvan', { who }) : t('Unvan')} className="md:col-span-2">
        <span className={label}>{t('Unvan')}</span>
        <div className="inline-flex rounded-lg border border-outline-variant p-0.5">
          {(['MALE', 'FEMALE'] as PassengerGender[]).map(g => {
            const on = dp.gender === g;
            return (
              <button key={g} type="button" role="radio" aria-checked={on} onClick={() => onChange({ gender: g })}
                className={`min-h-11 rounded-md px-4 text-sm font-medium ${on ? 'bg-primary text-on-primary' : 'text-on-surface'}`}>{t(GENDER_LABEL[g])}</button>
            );
          })}
        </div>
      </div>
      <div>
        <label htmlFor={`${uid}-birth`} className={label}>{t('Doğum tarihi')}</label>
        <input id={`${uid}-birth`} type="date" value={dp.birthDate} max={departureDay} onChange={e => onChange({ birthDate: e.target.value })} required className={input} />
      </div>
      {lap}
      {lead && (
        <>
          <div>
            <label htmlFor={`${uid}-email`} className={label}>{count > 1 ? t('E-posta (tüm yolcular için)') : t('E-posta (yolcunun kendi adresi)')}</label>
            <input id={`${uid}-email`} type="email" value={dp.email} autoComplete="email" onChange={e => onChange({ email: e.target.value })} required className={input} />
          </div>
          <div>
            <label htmlFor={`${uid}-phone`} className={label}>{count > 1 ? t('Telefon (tüm yolcular için)') : t('Telefon')}</label>
            <input id={`${uid}-phone`} type="tel" value={dp.phone} autoComplete="tel" inputMode="tel" onChange={e => onChange({ phone: e.target.value })} required className={input} />
          </div>
        </>
      )}
      {needsField(fields, 'PASSPORT') && (
        <>
          <div>
            <label htmlFor={`${uid}-pp`} className={label}>{t('Pasaport numarası')}</label>
            <input id={`${uid}-pp`} value={dp.passportNumber} autoComplete="off" maxLength={20} onChange={e => onChange({ passportNumber: e.target.value })} className={input} />
          </div>
          <div>
            <label htmlFor={`${uid}-ppc`} className={label}>{t('Pasaportu veren ülke (iki harfli kod)')}</label>
            <input id={`${uid}-ppc`} value={dp.passportCountry} autoComplete="off" maxLength={2} placeholder="TR" onChange={e => onChange({ passportCountry: e.target.value.toUpperCase() })} className={input} />
          </div>
          <div>
            <label htmlFor={`${uid}-ppe`} className={label}>{t('Pasaport son geçerlilik tarihi')}</label>
            <input id={`${uid}-ppe`} type="date" value={dp.passportExpiry} min={departureDay} onChange={e => onChange({ passportExpiry: e.target.value })} className={input} />
            <p className="mt-1 text-sm text-on-surface-variant">{t(PASSPORT_VALIDITY_NOTE)}</p>
          </div>
        </>
      )}
    </fieldset>
  );
}

interface FlightFormDraft {
  pax: Pax[]; lapPick: (number | null)[]; dpEdits: Partial<DuffelPassengerInput>[]; bagPick: ChosenBag[];
  offerSeats: ChosenOfferSeat[]; chips: (Traveller | null)[]; ticks: boolean[];
}

function OfferContent() {
  const { t, locale } = useT();
  const money = moneyIn(locale);
  const rules = usePlatformPolicies();
  const params = useSearchParams();
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const offerId = params.get('id') ?? '';
  // i2-4 (3): a dead, used or expired offer is searched again by us: same price goes on, another price asks, gone says so
  const [again, setAgain] = useState<FlightAgain | null>(null);
  const ownedOffers = useRef(new OwnOffers());
  // hog 01.01: a lower price goes on with one quiet line instead of a question
  const [fell, setFell] = useState<{ by: number; total: number } | null>(null);
  const onAgain = (r: FlightAgain) => {
    const step = againStep(r);
    if (step.action === 'switch') {
      if (step.fellBy && step.newTotal != null) setFell({ by: step.fellBy, total: step.newTotal });
      switchOffer(step.offerId);
    } else if (step.action === 'ask' || step.action === 'gone') setAgain(r);
  };
  const switchOffer = (id: string) => {
    // live 01.01: an offer we switch to is already ours; asking for an own request again asked for a new price forever
    ownedOffers.current.mark(id);
    const next = new URLSearchParams(params.toString());
    next.set('id', id);
    setAgain(null); setExpired(false); setError('');
    router.replace(`/flights/offer?${next.toString()}`, { scroll: false });
  };
  const onOfferGone = (code: string | null | undefined) => {
    setExpired(mustSearchAgain(code));
    if (!mustSearchAgain(code) || !offerId.startsWith('DFL.')) return;
    void findFlightAgain(offerId).then(r => onAgain(r.data)).catch(() => { /* the plain "search again" stays */ });
  };
  const adults = parseAdults(params.get('adults'));
  // FLIGHT-CHILDREN-CONTRACT 5: the party of the search; passengers are adults, then children, then lap infants.
  const party = partyFromParams(adults, params.get('childAges'), params.get('infantAges'));
  const mixed = isMixedParty(party);
  const types = passengerTypes(party);
  const ages = partyAges(party);
  const total = types.length;
  const seated = seatedCount(party);
  const childAgesKey = party.childAges.join(',');
  const infantAgesKey = party.infantAges.join(',');
  const [lapPick, setLapPick] = useState<(number | null)[]>([]);
  const infantOf = defaultInfantOf(types, lapPick);
  const pickLap = (k: number, adult: number) => setLapPick(() => infantOf.map((a, j) => (j === k ? adult : a)));
  const infantNo = (idx: number) => types.slice(0, idx).filter(t => t === 'INFANT').length;
  const lapFor = (i: number) => (types[i] === 'INFANT'
    ? <LapAdultPicker choices={lapAdultChoices(types, infantOf, infantNo(i))} value={infantOf[infantNo(i)]} onPick={a => pickLap(infantNo(i), a)} />
    : null);
  /** Order passengers with type and infantOf (contract 2); one-type parties keep today's payload. */
  const typed = <T extends Record<string, unknown>>(rows: T[]): T[] => (mixed ? typedPassengersPayload(rows, types, infantOf) : rows);
  const { plan } = usePlan();
  const cartNow = useCartItems();
  const [offer, setOffer] = useState<FlightOffer | null>(null);
  // hog 01.01: city names for the cart line ('Köln (CGN)'), looked up once per airport
  const [cities, setCities] = useState<Record<string, string>>({});
  const depCode = offer?.departureAirport ?? '', arrCode = offer?.arrivalAirport ?? '';
  useEffect(() => {
    for (const code of [depCode, arrCode]) {
      if (!code) continue;
      void airportCity(code).then(c => { if (c) setCities(m => (m[code] ? m : { ...m, [code]: c })); });
    }
  }, [depCode, arrCode]);
  const [seats, setSeats] = useState<AvailableSeat[]>([]);
  const [allowedSeatNos, setAllowedSeatNos] = useState<ReadonlySet<string>>(() => new Set());
  const [pax, setPax] = useState<Pax[]>([]);
  const prefill = passengerPrefill(user, authLoading);
  const list = Array.from({ length: total }, (_, i) => pax[i] ?? EMPTY_PAX);
  // i2: passengers 2.. take the further guests typed on the hotel page of the same plan (names only)
  const planNames = planGuestNames(cartNow, user);
  const firstOf = (i: number) => shownValue(list[i].first, i === 0 ? prefill?.firstName ?? '' : planNames[i - 1]?.firstName ?? '');
  const lastOf = (i: number) => shownValue(list[i].last, i === 0 ? prefill?.lastName ?? '' : planNames[i - 1]?.lastName ?? '');
  function patchPax(i: number, patch: Partial<Pax>) {
    setPax(prev => Array.from({ length: total }, (_, k) => (k === i ? { ...(prev[k] ?? EMPTY_PAX), ...patch } : (prev[k] ?? EMPTY_PAX))));
  }
  const { error, attempt, setError } = useFormError();
  const [openOrdersErr, setOpenOrdersErr] = useState(false);
  const [promoCode, setPromoCode] = useState('');
  const [expired, setExpired] = useState(false);
  const [busy, setBusy] = useState(false);
  // Back from the order: this offer is used, a second order needs a new search.
  const [ordered, setOrdered] = useState(false);
  usePageShown(() => { if (ordered) { setExpired(true); setError(t('Bu teklifle siparişiniz alındı. Yeni bir bilet için yeniden arayın.')); } });
  const [now, setNow] = useState(() => Date.now());
  const [feePerPax, setFeePerPax] = useState(0);
  const [dpEdits, setDpEdits] = useState<Partial<DuffelPassengerInput>[]>([]);
  const lead: DuffelPassengerInput = { ...emptyDuffelPassenger(user?.email ?? ''), ...(dpEdits[0] ?? {}) };
  // D112: one Duffel passenger per traveller; e-mail and phone are the lead's, given once.
  const dps: DuffelPassengerInput[] = Array.from({ length: total }, (_, i) => (i === 0 ? lead
    : { ...emptyDuffelPassenger(), ...(dpEdits[i] ?? {}), email: lead.email, phone: lead.phone }));
  const editDp = (idx: number, patch: Partial<DuffelPassengerInput>) =>
    setDpEdits(cur => Array.from({ length: Math.max(cur.length, idx + 1) }, (_, i) => (i === idx ? { ...(cur[i] ?? {}), ...patch } : cur[i] ?? {})));
  // D112: extra bags of a Duffel offer; a failure or `bags: []` = no section.
  const [offerBags, setOfferBags] = useState<OfferBag[]>([]);
  const [bagPick, setBagPick] = useState<ChosenBag[]>([]);
  const [bagNotice, setBagNotice] = useState<string | null>(null);
  const [extrasTick, setExtrasTick] = useState(0);
  // D110: Duffel seat map; a failure or `segments: []` = no map, the booking goes on without a seat.
  const [offerMap, setOfferMap] = useState<OfferSeatMap | null>(null);
  const [offerMapState, setOfferMapState] = useState<'idle' | 'loading' | 'ready' | 'failed'>('idle');
  const [offerMapTick, setOfferMapTick] = useState(0);
  const [offerSeats, setOfferSeats] = useState<ChosenOfferSeat[]>([]);
  const [seatNotice, setSeatNotice] = useState<string | null>(null);
  const duffelOfferId = offer && isDuffelOffer(offer) ? offer.offerId : '';
  // D114 saved travellers: chips above each card and the save checkbox under it (signed-in customers only).
  const saved = useSavedTravellers();
  const toast = useToast();
  const [chips, setChips] = useState<(Traveller | null)[]>([]);
  const [ticks, setTicks] = useState<boolean[]>([]);
  // Live 31.12: a guest's typed form survives the sign-in (memory, and through a Google redirect without identity
  // numbers: lib/form-draft-redirect).
  const draftKey = formDraftKey('flight', offerId, `${adults}|${childAgesKey}|${infantAgesKey}`);
  const keepDraft = () => saveFormDraft(draftKey, { pax, lapPick, dpEdits, bagPick, offerSeats, chips, ticks } satisfies FlightFormDraft);
  const userId = user ? String(user.id) : null;
  useEffect(() => {
    formDraftUserChanged(userId);
    const d = takeFormDraft<FlightFormDraft>(draftKey, userId);
    if (!d) return;
    /* eslint-disable react-hooks/set-state-in-effect */
    setPax(d.pax); setLapPick(d.lapPick); setDpEdits(d.dpEdits); setBagPick(d.bagPick); setOfferSeats(d.offerSeats); setChips(d.chips); setTicks(d.ticks);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [draftKey, userId]);
  const chipOf = (i: number) => chips[i] ?? null;
  const setAt = <T,>(arr: T[], i: number, v: T, empty: T) => Array.from({ length: Math.max(arr.length, i + 1) }, (_, k) => (k === i ? v : arr[k] ?? empty));
  /** The fields card i has (INTERNAL: name, identity and a child / infant birth date; Duffel: name, gender, birth date, passport). */
  const cardOf = (i: number, isDuffel: boolean): CardFields => (isDuffel
    ? { firstName: firstOf(i), lastName: lastOf(i), gender: dps[i].gender, birthDate: dps[i].birthDate,
      passportNumber: dps[i].passportNumber, passportCountry: dps[i].passportCountry, passportExpiry: dps[i].passportExpiry }
    : { firstName: firstOf(i), lastName: lastOf(i), identityType: list[i].identityType, identityNumber: list[i].identityNumber,
      nationality: list[i].nationality, ...(types[i] !== 'ADULT' ? { birthDate: list[i].birth } : {}) });
  function pickTraveller(i: number, isDuffel: boolean, t: Traveller) {
    if (chipOf(i)?.id === t.id) { setChips(c => setAt(c, i, null, null)); setTicks(c => setAt(c, i, false, false)); return; }
    const p = fillCard(cardOf(i, isDuffel), t);
    const names: Partial<Pax> = { ...(p.firstName !== undefined ? { first: p.firstName } : {}), ...(p.lastName !== undefined ? { last: p.lastName } : {}) };
    if (isDuffel) {
      patchPax(i, names);
      const { firstName: _f, lastName: _l, ...rest } = p; void _f; void _l;
      editDp(i, rest as Partial<DuffelPassengerInput>);
    } else {
      const identity: Partial<Pax> = p.identityType ? {
        identityType: p.identityType as IdentityType, identityNumber: p.identityNumber ?? '', nationality: p.nationality ?? '',
        nationalityQuery: p.identityType === 'PASSPORT' ? NATIONALITIES.find(n => n.code === p.nationality)?.name ?? '' : '',
      } : {};
      patchPax(i, { ...names, ...identity, ...(p.birthDate !== undefined ? { birth: p.birthDate } : {}) });
    }
    setChips(c => setAt(c, i, t, null));
    setTicks(c => setAt(c, i, false, false));
  }
  const chipRow = (i: number, isDuffel: boolean, day: string) => (
    <TravellerChips travellers={travellersForCard(saved, types[i], day, ageToType)} selectedId={chipOf(i)?.id ?? null}
      disabledIds={usedElsewhere(list.map((_, k) => chipOf(k)?.id ?? null), i)} onPick={tr => pickTraveller(i, isDuffel, tr)} label={passengerTitle(i, t)} />
  );
  const saveRow = (i: number, isDuffel: boolean) => {
    if (!saved) return null;
    const chip = chipOf(i);
    const mode = !chip ? 'save' : cardChanged(cardOf(i, isDuffel), chip) ? 'update' : null;
    return mode ? <SaveTravellerCheck mode={mode} checked={ticks[i] ?? false} label={passengerTitle(i, t)} onChange={on => setTicks(c => setAt(c, i, on, false))} /> : null;
  };
  const travellerActions = (isDuffel: boolean) => list.map((_, i) => afterOrderAction(cardOf(i, isDuffel), chipOf(i), ticks[i] ?? false));
  /** After the order (201): save / update / mark the saved travellers; a failure never blocks the order. */
  const afterOrder = (isDuffel: boolean) => { void runAfterOrder(travellerActions(isDuffel)).then(ok => { if (!ok) toast.info(t(SAVE_FAILED_TEXT)); }); };

  useEffect(() => {
    if (!duffelOfferId) return;
    let alive = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOfferMapState('loading');
    getOfferSeatMap(duffelOfferId)
      .then(res => { if (alive) { setOfferMap(res.data); setOfferMapState('ready'); } })
      .catch(() => { if (alive) { setOfferMap(null); setOfferMapState('failed'); } });
    return () => { alive = false; };
  }, [duffelOfferId, offerMapTick]);

  useEffect(() => {
    if (!duffelOfferId) return;
    let alive = true;
    getOfferExtras(duffelOfferId)
      .then(res => { if (alive) { const bags = res.data.bags ?? []; setOfferBags(bags); setBagPick(prev => keepOfferedBags(prev, bags)); } })
      .catch(() => { if (alive) { setOfferBags([]); setBagPick([]); } });
    return () => { alive = false; };
  }, [duffelOfferId, extrasTick]);

  // FLIGHT-AGENT 1.2: the fee is shown before payment; the order applies the fee in effect when it is created
  useEffect(() => {
    let alive = true;
    serviceFeeApi.publicFlight().then(f => { if (alive) setFeePerPax(effectiveFee(f)); }).catch(() => { /* line hidden, order still states the fee */ });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!offerId) return;
    let alive = true;
    getFlightOffer(offerId, adults, {
      childAges: childAgesKey ? childAgesKey.split(',').map(Number) : [], infantAges: infantAgesKey ? infantAgesKey.split(',').map(Number) : [],
    })
      .then(async res => {
        if (!alive) return;
        setOffer(res.data);
        if (isDuffelOffer(res.data)) {
          // i2-4 (hog): our own offer request for this flight, so nobody else's booking can kill it; once per page
          if (ownedOffers.current.ask(offerId)) {
            void ownFlightOffer(offerId).then(r => {
              if (!alive) return;
              onAgain(r.data);
            }).catch(() => { /* the shared offer stays, as before */ });
          }
          return; // Duffel: no Waylo seat map
        }
        try {
          // D107: the full list (occupied too) draws the cabin map; the offered cabin up to the per-passenger price stays selectable.
          const s = await getAllSeats(res.data.flightNumber);
          if (!alive) return;
          const allowed = seatsUpToPrice(seatsForCabin(s.data, res.data.cabin), res.data.totalAmount);
          setSeats(allowed.length > 0 ? s.data : []);
          setAllowedSeatNos(new Set(allowed.map(x => x.seatNumber)));
        } catch { /* seat choice is optional */ }
      })
      .catch(cause => {
        if (!alive) return;
        const code = (cause as ApiError).code;
        onOfferGone(code);
        setError(flightErrorMessage(cause, t('Teklif yüklenemedi.'), t));
      });
    return () => { alive = false; };
  }, [offerId, adults, childAgesKey, infantAgesKey, setError, t]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const left = useMemo(() => (offer ? secondsLeft(offer.expiresAt, now) : 0), [offer, now]);
  const timedOut = offer != null && left === 0;
  // Seats only for adults and children (the first `seated` passengers); a lap infant takes none.
  const chosenSeats = list.slice(0, seated).map(p => p.seat);
  const duffel = offer != null && isDuffelOffer(offer);
  // PERSONA-FIXES-CONTRACT 7.4: exit rows only for adults of 18 and older without a lap infant; a seat that became
  // barred (birth date or lap infant changed) is not counted and not sent.
  const exitBarred = exitRowBarred(types.slice(0, seated), infantOf, dps.map(p => p.birthDate), offer ? istanbulDay(offer.departureTime) : '');
  const seatsPicked = dropBarredExitSeats(seatsForPassengers(offerSeats, seated), exitSeatKeys(offerMap), exitBarred);
  const extrasTotal = duffel ? seatsTotal(seatsPicked) + bagsTotal(bagPick) : 0;
  const cartLabel = (o: FlightOffer) => (mixed ? `${o.flightNumber} ${o.departureAirport} -> ${o.arrivalAirport}, ${partyText(party)}` : flightCartLabel(o, adults));

  // PERSONA-FIXES-CONTRACT 7.9: the outbound leg of a round trip search still waits for its return
  const pendingFor = offer ? pendingReturnOf(params.get('back'), istanbulDay(offer.departureTime)) : null;
  const pendingReturn = pendingFor && !returnLegInCart(cartNow, pendingFor.returnDate) ? pendingFor : null;

  /** The cart item of this offer with the passengers of the form, or null after showing the form error. */
  function buildCartItem(): Omit<CartItem, 'id'> | null {
    if (!offer) return null;
    if (duffel) {
      const d = collectDuffel();
      if ('error' in d) { setError(d.error); return null; }
      return {
        vertical: 'FLIGHT', label: cartLabel(offer), amount: offer.groupTotal + extrasTotal,
        ...(seatsPicked.length > 0 ? { seats: seatsPicked } : {}),
        ...(bagsRequest(bagPick).length > 0 ? { bags: bagPick } : {}),
        currency: offer.currency, expiresAt: offer.expiresAt,
        ...(offer.testMode ? { testMode: true } : {}),
        trip: { flightNumber: offer.flightNumber, departureDate: offer.departureLocal ? offer.departureLocal.slice(0, 10) : istanbulDay(offer.departureTime), cabin: offer.cabin, passengers: total, ...(mixed ? { party: { adults: party.adults, children: party.childAges.length, infants: party.infantAges.length } } : {}) },
        when: cartWhen(depOf(offer), arrOf(offer), offer.departureAirport, offer.arrivalAirport, { departZone: offer.departureZone, arriveZone: offer.arrivalZone, fromName: cities[offer.departureAirport], toName: cities[offer.arrivalAirport] }),
        request: {
          offerId: offer.offerId,
          ...(d.group ? { flightPassengers: d.group } : { flightPassengers: [{ firstName: d.first, lastName: d.last }], ...d.payload }),
          ...(seatsPicked.length > 0 ? { seats: seatsRequest(seatsPicked) } : {}),
          ...(bagsRequest(bagPick).length > 0 ? { bags: bagsRequest(bagPick) } : {}),
        },
      };
    }
    const got = collectPassengers();
    if ('error' in got) { setError(got.error); return null; }
    return {
      vertical: 'FLIGHT', label: cartLabel(offer), amount: offer.groupTotal,
      currency: offer.currency, expiresAt: offer.expiresAt,
      ...(offer.testMode ? { testMode: true } : {}),
      trip: { flightNumber: offer.flightNumber, departureDate: offer.departureLocal ? offer.departureLocal.slice(0, 10) : istanbulDay(offer.departureTime), cabin: offer.cabin, passengers: total, ...(mixed ? { party: { adults: party.adults, children: party.childAges.length, infants: party.infantAges.length } } : {}) },
      when: cartWhen(depOf(offer), arrOf(offer), offer.departureAirport, offer.arrivalAirport, { departZone: offer.departureZone, arriveZone: offer.arrivalZone, fromName: cities[offer.departureAirport], toName: cities[offer.arrivalAirport] }),
      request: { offerId: offer.offerId, flightPassengers: got.passengers },
    };
  }

  /** Duffel passengers: names plus the section 5 fields for every adult, or an error text ("2. yolcu: ..." for a group). Passport data only goes into the request, never into storage. */
  function collectDuffel(): { first: string; last: string; payload: Record<string, string>; group: Record<string, string>[] | null } | { error: string } {
    const departureDay = offer ? istanbulDay(offer.departureTime) : '';
    for (let i = 0; i < total; i++) {
      const who = total > 1 ? 'x' : '';
      if (!isValidPassengerName(firstOf(i)) || !isValidPassengerName(lastOf(i))) return { error: withPassenger(who, i, t(NAME_ERROR), t) };
      const err = duffelPassengerError(dps[i], departureDay, offer?.passengerFields, mixed ? b => typedBirthDateError(types[i], b, departureDay, { index: i, age: ages[i] }, t) : undefined, t);
      if (err) return { error: withPassenger(who, i, err, t) };
    }
    const group = total > 1
      ? typed(duffelPassengersPayload(dps.map((p, i) => ({ ...p, firstName: firstOf(i), lastName: lastOf(i) })),
        { email: lead.email, phone: normalizePhone(lead.phone) ?? lead.phone.trim() }, needsField(offer?.passengerFields, 'PASSPORT')))
      : null;
    return { first: firstOf(0).trim(), last: lastOf(0).trim(), payload: duffelPassengerPayload(lead, offer?.passengerFields), group };
  }

  /** Validated passengers for the order, or an error text. */
  function collectPassengers(): { passengers: FlightPassengerInput[] } | { error: string } {
    const out: FlightPassengerInput[] = [];
    const departureDay = offer ? istanbulDay(offer.departureTime) : '';
    for (let i = 0; i < total; i++) {
      const p = list[i];
      const first = firstOf(i), last = lastOf(i);
      const who = total > 1 ? 'x' : '';
      if (!isValidPassengerName(first) || !isValidPassengerName(last)) return { error: withPassenger(who, i, t(NAME_ERROR), t) };
      const idErr = identityError(p);
      if (idErr) return { error: withPassenger(who, i, t(idErr), t) };
      const birthErr = types[i] !== 'ADULT' ? typedBirthDateError(types[i], p.birth, departureDay, { index: i, age: ages[i] }, t) : null;
      if (birthErr) return { error: withPassenger(who, i, birthErr, t) };
      out.push({
        firstName: first.trim(), lastName: last.trim(), ...identityPayload(p),
        ...(p.seat && types[i] !== 'INFANT' ? { seatNumber: p.seat } : {}), ...(types[i] !== 'ADULT' ? { birthDate: p.birth } : {}),
      });
    }
    if (duplicateIdentityIndex(list) >= 0) return { error: t(DUPLICATE_IDENTITY_MESSAGE) };
    return { passengers: mixed ? typedPassengersPayload(out as (FlightPassengerInput & Record<string, unknown>)[], types, infantOf) : out };
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!offer) return;
    const invalid = firstInvalid(event.currentTarget, t); // z6: our own message, not the browser's English bubble
    if (invalid) { setError(invalid); return; }
    if (authLoading) return; // F78: session not read yet, never bounce a member through /login
    if (!user) { keepDraft(); router.push(currentLoginUrl()); return; }
    if (duffel) {
      const d = collectDuffel();
      if ('error' in d) { setError(d.error); return; }
      setBusy(true);
      setError('');
      try {
        const promo = promoCode.trim() ? normalizePromoCode(promoCode) : undefined;
        const seatsBody = seatsPicked.length > 0 ? { seats: seatsRequest(seatsPicked) } : {};
        const bagsBody = bagsRequest(bagPick).length > 0 ? { bags: bagsRequest(bagPick) } : {};
        const res = d.group
          ? await postDuffelGroupOrder({ offerId: offer.offerId, flightPassengers: d.group, ...seatsBody, ...bagsBody }, promo)
          : await postFlightOrder({
            offerId: offer.offerId, passengerFirstName: d.first, passengerLastName: d.last, ...d.payload, ...(promo ? { promoCode: promo } : {}),
            ...seatsBody, ...bagsBody,
          });
        afterOrder(true);
        setOrdered(true);
        router.push(`/orders?created=${encodeURIComponent(res.data.id)}`);
      } catch (cause) {
        const code = (cause as ApiError).code;
        if (code === 'SEAT_UNAVAILABLE') {
          // The seat was taken meanwhile: the message sits on the map, the choice is cleared and the map reloads.
          setSeatNotice(flightErrorMessage(code, '', t));
          setOfferSeats([]);
          setOfferMapTick(t => t + 1);
          return;
        }
        if (code === 'BAG_UNAVAILABLE') {
          // The bag is no longer offered: the message sits on the bag section, the choice is cleared and the extras reload.
          setBagNotice(flightErrorMessage(code, '', t));
          setBagPick([]);
          setExtrasTick(t => t + 1);
          return;
        }
        onOfferGone(code);
        setError(promoErrorMessage(code) ? t(promoErrorMessage(code) ?? '') : orderFailText(code, (cause as ApiError).status, `${offer.flightNumber} ${offer.departureAirport} → ${offer.arrivalAirport}`, t));
      } finally {
        setBusy(false);
      }
      return;
    }
    const got = collectPassengers();
    if ('error' in got) { setError(got.error); return; }
    setBusy(true);
    setError('');
    try {
      const promo = promoCode.trim() ? normalizePromoCode(promoCode) : undefined;
      const res = total === 1
        ? await postFlightOrder({
          offerId: offer.offerId,
          seatNumber: got.passengers[0].seatNumber,
          passengerFirstName: got.passengers[0].firstName,
          passengerLastName: got.passengers[0].lastName,
          identityType: got.passengers[0].identityType,
          identityNumber: got.passengers[0].identityNumber,
          ...(got.passengers[0].nationality ? { nationality: got.passengers[0].nationality } : {}),
          ...(promo ? { promoCode: promo } : {}),
        })
        : await postFlightGroupOrder(offer.offerId, got.passengers, promo);
      afterOrder(false);
      setOrdered(true);
      router.push(`/orders?created=${encodeURIComponent(res.data.id)}`);
    } catch (cause) {
      const code = (cause as ApiError).code;
      onOfferGone(code);
      const openText = openOrdersText(code, ((cause as ApiError).body as { details?: unknown } | null)?.details, t);
      setOpenOrdersErr(openText !== null);
      if (openText) { setError(openText); return; }
      setError(promoErrorMessage(code) ? t(promoErrorMessage(code) ?? '') : orderFailText(code, (cause as ApiError).status, `${offer.flightNumber} ${offer.departureAirport} → ${offer.arrivalAirport}`, t));
    } finally {
      setBusy(false);
    }
  }

  if (!offerId) return <p className="py-12 text-center text-sm text-on-surface-variant">{t('Teklif seçilmedi.')} <Link href="/flights" className="text-primary underline">{t('Uçuş ara')}</Link></p>;

  return (
    <div className="space-y-space-md">
      <h2 className="text-xl font-semibold text-on-surface tracking-tight">{t('Yolcu Bilgileri')}</h2>
      <FormError message={error} attempt={attempt} className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{openOrdersErr && <> <Link href="/orders" className="font-medium underline" data-testid="open-orders-link">{t(OPEN_ORDERS_LINK_TEXT)}</Link></>}</FormError>
      {again?.kind === 'CHANGED' && again.offer && (
        <div role="alert" className="space-y-2 rounded-xl bg-tertiary-container p-3 text-sm text-on-tertiary-container" data-testid="flight-again-changed">
          <p>{t('Aynı uçuşu yeniden bulduk, fiyatı değişti: {old} yerine {new}. Yazdığınız bilgiler duruyor.', { old: moneyIn(locale)(again.oldTotal ?? 0, 'TRY'), new: moneyIn(locale)(again.newTotal ?? 0, 'TRY') })}</p>
          <button type="button" onClick={() => switchOffer(again.offer!.offerId)} className="inline-flex min-h-11 items-center rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary">{t('Yeni fiyatla devam et')}</button>
        </div>
      )}
      {fell && !again && <p className="text-sm text-on-surface-variant" data-testid="flight-price-fell">{t('Fiyat {by} düştü, güncel fiyat {total}', { by: moneyIn(locale)(fell.by, 'TRY'), total: moneyIn(locale)(fell.total, 'TRY') })}</p>}
      {again?.kind === 'GONE' && <p role="alert" className="text-sm text-error" data-testid="flight-again-gone">{t('Bu uçuş artık satışta değil. Yazdığınız bilgiler duruyor, başka bir uçuş seçebilirsiniz.')}</p>}
      {expired && <Link href="/flights" className="inline-flex min-h-11 items-center rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary">{t('Yeniden ara')}</Link>}
      {offer && (
        <>
          <div className="rounded-xl bg-surface-container-lowest p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <p className="text-lg font-bold text-on-surface">{offer.flightNumber} · {offer.departureAirport} - {offer.arrivalAirport}</p>
              <div className="ml-auto text-right">
                <p className="text-lg font-bold text-primary">{money(withServiceFee(mixed ? offer.groupTotal : offer.totalAmount, feePerPax, mixed ? seated : 1, offer.currency), offer.currency)}</p>
                <p className="text-xs text-on-surface-variant" data-testid={mixed ? 'offer-party-line' : undefined}>{priceNoteText(mixed ? partyForText(party, t) : t('kişi başı'), feePerPax, offer.currency, t)}</p>
                {mixed && fareBreakdownLines(offer, partyCounts(party), feePerPax, withServiceFee(offer.groupTotal, feePerPax, seated, offer.currency), (v) => money(v, offer.currency), t) && (
                  <ul className="mt-1 text-xs text-on-surface-variant" data-testid="offer-fare-breakdown">
                    {fareBreakdownLines(offer, partyCounts(party), feePerPax, withServiceFee(offer.groupTotal, feePerPax, seated, offer.currency), (v) => money(v, offer.currency), t)?.map(l => <li key={l} className="whitespace-nowrap">{l}</li>)}
                  </ul>
                )}
              </div>
            </div>
            <p className="mt-1 text-xs text-on-surface-variant">{offer.airline} · {t(cabinText(offer.cabin))}</p>
            {!duffel && carrierAgentLines(offer.airline, t).map(l => <p key={l} className="text-xs text-on-surface-variant" data-testid="flight-carrier-agent">{l}</p>)}
            <DuffelCardHead o={offer} />
            <p className="mt-1 text-xs text-on-surface-variant">{t('Kalkış {departure} · Varış {arrival}', { departure: dateTime(depOf(offer), locale), arrival: dateTime(arrOf(offer), locale) })} · {duffel ? offerMiddleText(offer, t) : `${durationText(travelMinutes(offer.departureTime, offer.arrivalTime), t)} · ${t('Aktarmasız')}`}</p>
            {duffel && <DuffelSegments offer={offer} />}
            {duffel && <DuffelCardRules o={offer} rule={platformPolicyText('FLIGHT', rules.FLIGHT_DUFFEL, offer.departureTime, undefined, t)} />}
            {duffel && fxNote(offer, t) && <p className="mt-2 text-xs text-on-surface-variant" data-testid="fx-note">{fxNote(offer, t)}</p>}
            {!mixed && adults > 1 && <p className="mt-1 text-sm font-semibold text-on-surface">{groupTotalText(adults, offer.groupTotal, offer.currency, feePerPax, t)}</p>}
            {!duffel && <p className="mt-1 text-xs text-on-surface-variant" data-testid="flight-cancel-rule">{joinSentences(platformPolicyText('FLIGHT', rules.FLIGHT, offer.departureTime, undefined, t), feePerPax > 0 ? t(SERVICE_FEE_NOT_REFUNDED) : null)}</p>}
            {duffel && feePerPax > 0 && <p className="mt-1 text-xs text-on-surface-variant">{t(SERVICE_FEE_NOT_REFUNDED)}</p>}
            <p className={`mt-2 text-xs font-medium ${timedOut ? 'text-error' : 'text-on-surface-variant'}`}>
              {timedOut ? t('Teklifin süresi doldu') : t('Teklif {left} daha geçerli', { left: formatCountdown(left) })}
            </p>
          </div>
          {timedOut ? (
            <Link href="/flights" className="inline-flex min-h-11 items-center rounded-lg bg-primary px-4 py-2 text-sm font-medium text-on-primary">{t('Yeniden ara')}</Link>
          ) : (
            <form onSubmit={submit} noValidate className="space-y-3 rounded-xl bg-surface-container-lowest p-4 shadow-sm">
              {duffel ? list.map((_, i) => (
                <div key={i} className="space-y-2">
                  {chipRow(i, true, istanbulDay(offer.departureTime))}
                  <DuffelPassengerCard index={i} count={total} first={firstOf(i)} last={lastOf(i)} dp={dps[i]} fields={offer.passengerFields} departureDay={istanbulDay(offer.departureTime)}
                    type={mixed ? types[i] : undefined} age={ages[i]} lap={lapFor(i)} submitted={!!error}
                    onNames={patch => patchPax(i, { ...(patch.first !== undefined ? { first: patch.first } : {}), ...(patch.last !== undefined ? { last: patch.last } : {}) })}
                    onChange={patch => editDp(i, patch)} />
                  {saveRow(i, true)}
                </div>
              )) : list.map((p, i) => (
                <div key={i} className="space-y-2">
                  {chipRow(i, false, istanbulDay(offer.departureTime))}
                  <PassengerCard index={i} pax={p} firstName={firstOf(i)} lastName={lastOf(i)} onChange={patch => patchPax(i, patch)}
                    title={mixed ? typedPassengerTitle(i, types[i], ages[i], t) : passengerTitle(i, t)} type={types[i]} age={ages[i]} departureDay={istanbulDay(offer.departureTime)} lap={lapFor(i)} submitted={!!error} />
                  {saveRow(i, false)}
                </div>
              ))}
              {!duffel && seats.length > 0 && (
                <SeatMap seats={seats} allowed={allowedSeatNos} chosen={chosenSeats} currency={offer.currency}
                  onChange={next => setPax(prev => Array.from({ length: total }, (_, k) => ({ ...(prev[k] ?? EMPTY_PAX), seat: k < seated ? next[k] ?? '' : '' })))} />
              )}
              {duffel && (
                <OfferSeatMapSection map={offerMap} loading={offerMapState === 'idle' || offerMapState === 'loading'} failed={offerMapState === 'failed'}
                  chosen={seatsPicked} notice={seatNotice} passengers={seated} exitBarred={exitBarred} onChange={next => { setOfferSeats(next); setSeatNotice(null); }} />
              )}
              {duffel && offerBags.length > 0 && (
                <BagsSection bags={offerBags} passengers={total} segments={offer.segments} chosen={bagPick} notice={bagNotice}
                  onChange={next => { setBagPick(next); setBagNotice(null); }} />
              )}
              {duffel && <DuffelNotices offer={offer} />}
              <p className="text-xs text-on-surface-variant" data-testid="flight-need-note">{t(FLIGHT_NEED_TEXT)}</p>
              <div>
                <PromoCodeField vertical="UÇUŞ" grossAmount={offer.groupTotal} currency={offer.currency} code={promoCode} onCodeChange={setPromoCode} />
              </div>
              <div>
                {feePerPax > 0 && (
                  <p className="mb-1 flex justify-between text-sm text-on-surface-variant" data-testid="flight-service-fee">
                    <span>{serviceFeeLabel(feePerPax, t, locale)}</span><span>{money(serviceFeeTotal(feePerPax, seated), offer.currency)}</span>
                  </p>
                )}
                {duffel && seatsPicked.length > 0 && (
                  <p className="mb-1 text-sm text-on-surface-variant" data-testid="flight-seats-line">{seatsLineText(seatsPicked, v => money(v, offer.currency), t)}</p>
                )}
                {duffel && bagsLineText(bagPick, v => money(v, offer.currency), t) && (
                  <p className="mb-1 text-sm text-on-surface-variant" data-testid="flight-bags-line">{bagsLineText(bagPick, v => money(v, offer.currency), t)}</p>
                )}
                <p className="mb-2 text-sm font-semibold text-on-surface">
                  {feePerPax > 0 ? t(SERVICE_FEE_TOTAL_LABEL) : t('Toplam')}: {money(offer.groupTotal + extrasTotal + serviceFeeTotal(feePerPax, seated), offer.currency)}
                </p>
                <div>
                  {pendingReturn && <p className="mb-2 rounded-lg bg-warning-container px-3 py-2 text-sm text-on-warning-container" data-testid="offer-only-outbound">{onlyOutboundText(pendingReturn.returnDate, t)}</p>}
                  <AddToCartButton disabled={busy} className={`${PRIMARY_BUTTON} w-full`} label={pendingReturn ? t(ADD_AND_PICK_RETURN_TEXT) : undefined} onGuest={keepDraft} onAdded={() => {
                    dropFormDraft(draftKey);
                    // D114: the cart order (201) saves / updates / marks these travellers later (memory only).
                    travellerActions(duffel).forEach((a, i) => setPending(flightPassengerKey(offer.offerId, i), a));
                  }} next={pendingReturn ? pendingReturn.returnList : nextAfterAdd(plan, 'FLIGHT', { departureDay: istanbulDay(offer.departureTime), arrivalDay: istanbulDay(offer.arrivalTime) })} build={() => {
                    const built = buildCartItem();
                    return built && pendingReturn ? { ...built, round: pendingReturn } : built;
                  }} />
                </div>
                <button disabled={busy} className={`${OUTLINE_BUTTON} mt-2 w-full`}>
                  {busy ? t('Sipariş oluşturuluyor...') : pendingReturn ? t(ONLY_OUTBOUND_BUY_TEXT) : t('Sipariş Oluştur ve Öde')}
                </button>
                <p className="mt-2 text-xs text-on-surface-variant">{t('Siparişten sonra ödemeyi Seyahatlerim sayfasından yaparsınız.')}</p>
              </div>
            </form>
          )}
        </>
      )}
    </div>
  );
}

export default function FlightOfferPage() {
  return <Suspense fallback={null}><OfferContent /></Suspense>;
}
