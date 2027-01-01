import { useMemo, useState } from 'react';
import { BirthDateField } from '@/components/BirthDateField';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Stack, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { ApiError } from '@/api';
import { AppHeader } from '@/components/AppHeader';
import { useToast } from '@/components/Toast';
import { setReturnTo } from '@/features/auth/gate';
import { useCart } from '@/features/cart/CartContext';
import { dropFormDraft, formDraftKey, saveFormDraft } from '@/features/formDraft';
import { useFormDraftRestore } from '@/features/useFormDraftRestore';
import { PRIVACY_LINK_TEXT } from '@/features/legal/legalTexts';
import { addedToast, ADD_FAILED_TEXT } from '@/features/plan/flow';
import { SaveTravellerCheck, TravellerChips, useSavedTravellers } from '@/features/travellers/TravellerChips';
import { afterOrderAction, cardChanged, fillCard, usedElsewhere, SAVE_FAILED_TEXT, type Traveller as SavedTraveller } from '@/features/travellers/helpers';
import { runAfterOrder } from '@/features/travellers/api';
import { setPending, tourTravellerKey } from '@/features/travellers/pending';
import { filterNationalities, nationalityName } from '@/features/bus/identity';
import { AsyncView, Button, ErrorBanner, Field, FieldError, Muted } from '@/components/ui';
import { Tap } from '@/components/Tap';
import { useAuth } from '@/features/auth/AuthContext';
import { planGuestNames } from '@/features/auth/prefill';
import { useAsync } from '@/features/useAsync';
import { useT } from '@/i18n/LanguageContext';
import { tourApi, tourPhotoSrc } from '@/features/tours/api';
import {
  AGENCY_CANCEL_NOTE, DEPARTURE_STATE_LABEL, EMPTY_TRAVELLER, TOUR_KVKK_NOTE, freeCancelLabel, istanbulToday, tourCartItem, departurePrice, departureText, durationLabel,
  formatTry, needsGuardian, partyTotal, tourErrorText, tourOrderRequest, validateTravellers,
  type PublicTour, type Translate, type Traveller, type TravellerErrors,
} from '@/features/tours/tours';
import { space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles } from '@/theme/ThemeContext';
import { departureMinimumLines } from '@/features/tours/tourMinimum';
import { COMPLAINT_ROUTE_TEXT, INSURANCE_SCOPE_TEXT, buyerFactLines, dayMealsText, insuranceLine, mealCounts, mealCountsText } from '@/features/tours/tourTrust';
import { SourceLanguageNote } from '@/components/SourceLanguageNote';
import { dayMonthYearText } from '@/features/shortDate';

/** Chip and "Yolcularıma kaydet" state of one traveller card (features/travellers, D114). */
interface SaveState { chip: SavedTraveller | null; ticked: boolean }
const NO_SAVE: SaveState = { chip: null, ticked: false };
/** The card as features/travellers sees it (nationality '' instead of null). */
const card = (x: Traveller) => ({ ...x, nationality: x.nationality ?? '' });
/** A guest's typed tour form kept through the sign-in (features/formDraft: memory only, identities included). */
interface TourFormDraft {
  departureId: string | null; travellers: Traveller[]; saveState: SaveState[]; singleRooms: number; phone: string; email: string;
}

/** A tour error text, also "N. katılımcı: ..." from tourErrorText, through the translation keys (same as the web page). */
function tText(t: Translate, text: string): string {
  const m = /^(\d+)\. katılımcı: (.*)$/.exec(text);
  return m ? t('{n}. katılımcı: {text}', { n: m[1], text: t(m[2]) }) : t(text);
}

/** DECISIONS-3112 8.3 and 8.4 tour detail and booking (twin of the web page /turlar/[id]). */
export default function TourDetail() {
  const router = useRouter();
  const s = useStyles(makeStyles);
  const { t } = useT();
  const { id } = useLocalSearchParams<{ id: string }>();
  const state = useAsync(() => tourApi.get(id).catch((e) => {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }), [id]);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/turlar' as Href));
  return (
    <View style={s.root}>
      <Stack.Screen options={{ headerShown: false }} />
      <AppHeader title={state.data?.title ?? t('Tur')} onBack={back} />
      <ScrollView style={s.root} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        <AsyncView<PublicTour | null> state={state} isEmpty={(d) => !d} emptyText={t('Bu tur yayında değil.')}>
          {(tour) => (tour ? <Body tour={tour} /> : null)}
        </AsyncView>
      </ScrollView>
    </View>
  );
}

/** Searchable nationality list like the bus identity fields (features/bus/identity); keeps the country code. */
function NationalityPicker({ code, prefix, onChange }: { code: string | null; prefix: string; onChange: (code: string | null) => void }) {
  const s = useStyles(makeStyles);
  const { t } = useT();
  const [query, setQuery] = useState('');
  const chosenName = code ? nationalityName(code) : null;
  if (chosenName) {
    return (
      <Tap accessibilityRole="button" accessibilityLabel={t('Uyruk {name}, değiştir', { name: t(chosenName) })} style={s.dep}
        onPress={() => { setQuery(''); onChange(null); }}>
        <Text style={s.p}>{t('Uyruk: {name}', { name: t(chosenName) })}</Text>
      </Tap>
    );
  }
  const options = filterNationalities(query, t).slice(0, 6);
  return (
    <>
      <Field label={t('Uyruk')} accessibilityLabel={`${prefix} ${t('Uyruk')}`} placeholder={t('Ülke ara')} value={query} onChangeText={setQuery} autoCorrect={false} />
      {options.map((n) => (
        <Tap key={n.code} accessibilityRole="button" accessibilityLabel={t('Uyruk {name}', { name: t(n.name) })} style={s.dep} onPress={() => onChange(n.code)}>
          <Text style={s.p}>{t(n.name)}</Text>
        </Tap>
      ))}
      {options.length === 0 ? <Muted>{t('Eşleşen ülke yok.')}</Muted> : null}
    </>
  );
}

function TravellerFields({ i, tr, all, departureDate, errors, onChange, saved, save, onSave, usedIds }: {
  i: number; tr: Traveller; all: Traveller[]; departureDate: string; errors: TravellerErrors; onChange: (t: Traveller) => void;
  saved: SavedTraveller[] | null; save: SaveState; onSave: (s: SaveState) => void; usedIds: Set<string>;
}) {
  const s = useStyles(makeStyles);
  const { t } = useT();
  const err = (m: string | undefined) => (m ? t(m) : null);
  const minor = !!tr.birthDate && needsGuardian(tr.birthDate, departureDate);
  const adults = all.map((x, k) => ({ x, k })).filter(({ x, k }) => k !== i && x.birthDate && !needsGuardian(x.birthDate, departureDate));
  // s4 item 10: the guardian travels along and gave a phone, it is not asked again
  const chosen = tr.guardianOf != null ? all[tr.guardianOf - 1] : null;
  const guardianWithPhone = chosen && (chosen.phone ?? '').trim() && !(tr.guardianPhone ?? '').trim() ? chosen : null;
  return (
    <View style={s.box}>
      <Text style={s.h3} accessibilityRole="header">{t('{n}. katılımcı', { n: i + 1 })}</Text>
      <TravellerChips travellers={saved} selectedId={save.chip?.id ?? null} disabledIds={usedIds} a11yPrefix={t('{n}. katılımcı', { n: i + 1 })}
        onPick={(p) => {
          if (save.chip?.id === p.id) { onSave(NO_SAVE); return; }
          const patch = fillCard(card(tr), p);
          onChange({ ...tr, ...patch, nationality: patch.nationality ? patch.nationality : (patch.identityType === 'TCKN' ? null : tr.nationality) } as Traveller);
          onSave({ chip: p, ticked: false });
        }} />
      <Field label={t('Ad')} value={tr.firstName} onChangeText={(v) => onChange({ ...tr, firstName: v })} autoComplete="given-name" />
      <FieldError message={err(errors.firstName)} />
      <Field label={t('Soyad')} value={tr.lastName} onChangeText={(v) => onChange({ ...tr, lastName: v })} autoComplete="family-name" />
      <FieldError message={err(errors.lastName)} />
      <View style={s.row}>
        {(['TCKN', 'PASSPORT'] as const).map((k) => (
          <Tap key={k} onPress={() => onChange({ ...tr, identityType: k })} accessibilityRole="radio" accessibilityState={{ selected: tr.identityType === k }}
            style={[s.chip, tr.identityType === k && s.chipOn]}>
            <Text style={s.chipText}>{k === 'TCKN' ? t('T.C. kimlik') : t('Pasaport')}</Text>
          </Tap>
        ))}
      </View>
      <Field label={tr.identityType === 'TCKN' ? t('T.C. kimlik numarası') : t('Pasaport numarası')} value={tr.identityNumber}
        keyboardType={tr.identityType === 'TCKN' ? 'number-pad' : 'default'} onChangeText={(v) => onChange({ ...tr, identityNumber: v })} />
      <FieldError message={err(errors.identityNumber)} />
      {tr.identityType === 'PASSPORT' ? (
        <>
          <NationalityPicker code={tr.nationality} prefix={t('{n}. katılımcı', { n: i + 1 })} onChange={(c) => onChange({ ...tr, nationality: c })} />
          <FieldError message={err(errors.nationality)} />
        </>
      ) : null}
      <BirthDateField label={t('Doğum tarihi')} value={tr.birthDate} onChange={(iso) => onChange({ ...tr, birthDate: iso })} />
      <FieldError message={err(errors.birthDate)} />
      {!!tr.birthDate && !minor ? (
        <>
          <Field label={t('Cep telefonu (isteğe bağlı)')} value={tr.phone ?? ''} keyboardType="phone-pad" onChangeText={(v) => onChange({ ...tr, phone: v })} />
          <Muted>{t('Tur günü rehber ve acente bu numarayla size ulaşır. Yalnız bu tur için kullanılır.')}</Muted>
          <FieldError message={err(errors.phone)} />
        </>
      ) : null}
      {minor ? (
        <View style={s.guardian}>
          <Muted>{t('Bu katılımcı kalkış günü 18 yaşından küçük. Veli bilgisi gerekir.')}</Muted>
          {adults.length > 0 ? (
            <View style={s.row}>
              {adults.map(({ x, k }) => (
                <Tap key={k} onPress={() => onChange({ ...tr, guardianOf: tr.guardianOf === k + 1 ? null : k + 1 })} accessibilityRole="radio"
                  accessibilityState={{ selected: tr.guardianOf === k + 1 }} style={[s.chip, tr.guardianOf === k + 1 && s.chipOn]}>
                  <Text style={s.chipText}>{t('Veli: {name}', { name: `${x.firstName} ${x.lastName}`.trim() || t('{n}. katılımcı', { n: k + 1 }) })}</Text>
                </Tap>
              ))}
            </View>
          ) : null}
          <FieldError message={err(errors.guardianOf)} />
          {tr.guardianOf == null ? (
            <>
              <Field label={t('Veli adı soyadı')} value={tr.guardianName ?? ''} onChangeText={(v) => onChange({ ...tr, guardianName: v })} />
              <FieldError message={err(errors.guardianName)} />
            </>
          ) : null}
          {guardianWithPhone ? <Muted>{t('Veli telefonu: {name} için yazdığınız numara.', { name: `${guardianWithPhone.firstName} ${guardianWithPhone.lastName}`.trim() })}</Muted> : (
            <Field label={t('Veli telefonu')} value={tr.guardianPhone ?? ''} keyboardType="phone-pad" onChangeText={(v) => onChange({ ...tr, guardianPhone: v })} />
          )}
          <FieldError message={err(errors.guardianPhone)} />
        </View>
      ) : null}
      {saved && (!save.chip || cardChanged(card(tr), save.chip)) ? (
        <SaveTravellerCheck mode={save.chip ? 'update' : 'save'} checked={save.ticked} a11yPrefix={t('{n}. katılımcı', { n: i + 1 })}
          onChange={(on) => onSave({ ...save, ticked: on })} />
      ) : null}
    </View>
  );
}

function Body({ tour }: { tour: PublicTour }) {
  const router = useRouter();
  const s = useStyles(makeStyles);
  const { t, locale } = useT();
  const { user } = useAuth();
  const [departureId, setDepartureId] = useState<string | null>(tour.departures[0]?.id ?? null);
  const [travellers, setTravellers] = useState<Traveller[]>([{ ...EMPTY_TRAVELLER }]);
  // TOUR-TRUST-CONTRACT 3: the single rooms are the adults ticked for one, so the names and the number never differ
  const singleRooms = travellers.filter((x) => x.singleRoom).length;
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState(user?.email ?? '');
  const [errors, setErrors] = useState<TravellerErrors[]>([]);
  const [contactError, setContactError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [buying, setBuying] = useState(false);
  const [saveState, setSaveState] = useState<SaveState[]>([]);
  const saved = useSavedTravellers();
  const cart = useCart();
  const toast = useToast();
  const stateAt = (k: number) => saveState[k] ?? NO_SAVE;
  const chipIds = travellers.map((_, k) => stateAt(k).chip?.id ?? null);
  // A guest's typed form survives the sign-in of both buttons (features/formDraft, memory only; twin of the web page).
  const draftKey = formDraftKey('tour', tour.id, '');
  const keepDraft = () => saveFormDraft(draftKey, { departureId, travellers, saveState, singleRooms, phone, email } satisfies TourFormDraft);
  useFormDraftRestore<TourFormDraft>(draftKey, user?.id != null ? String(user.id) : null, (d) => {
    if (d.departureId && tour.departures.some((x) => x.id === d.departureId)) setDepartureId(d.departureId);
    setTravellers(d.travellers); setSaveState(d.saveState); setPhone(d.phone); setEmail(d.email);
  });
  const afterOrder = () => travellers.map((x, k) => afterOrderAction(card(x), stateAt(k).chip, stateAt(k).ticked));
  const departure = tour.departures.find((d) => d.id === departureId) ?? null;
  const total = useMemo(() => (departure
    ? partyTotal(departurePrice(tour, departure), travellers.map((x) => x.birthDate), departure.date, singleRooms) : null),
  [tour, departure, travellers, singleRooms]);
  const photo = tourPhotoSrc(tour.photoUrls[0]);

  /** Checks the form; true when it can be ordered or put into the cart. */
  function formOk(): boolean {
    if (!departure) return false;
    const today = istanbulToday();
    const e = validateTravellers(travellers, departure.date, today, { minAge: tour.minAge, maxAge: tour.maxAge });
    setErrors(e);
    const ok = /^\+?[0-9 ()-]{10,20}$/.test(phone.trim()) && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim());
    setContactError(ok ? null : t('Geçerli bir telefon numarası ve e-posta adresi yazın.'));
    if (e.some((x) => Object.keys(x).length > 0) || !ok) {
      // z8 #6: the first problem in words where it is seen, not only as a line further down
      const i = e.findIndex((x) => Object.keys(x).length > 0);
      const first = i >= 0 ? Object.values(e[i]).find(Boolean) : null;
      toast.show(i >= 0 && first ? `${t('{n}. katılımcı', { n: i + 1 })}: ${t(first as string)}` : t('Geçerli bir telefon numarası ve e-posta adresi yazın.'));
      return false;
    }
    if (travellers.length > departure.free) { setError(t('Bu kalkışta {count} boş yer var.', { count: departure.free })); return false; }
    return true;
  }
  function toLogin() { keepDraft(); setReturnTo(`/tur/${tour.id}`); router.navigate('/(auth)/login' as Href); }

  async function buy() {
    if (!departure || !formOk()) return;
    if (!user) { toLogin(); return; }
    setBuying(true);
    setError(null);
    try {
      const res = await tourApi.order(tourOrderRequest(departure.id, travellers, singleRooms, { phone, email }));
      dropFormDraft(draftKey);
      const actions = afterOrder();
      if (actions.some((a) => a.kind !== 'none')) void runAfterOrder(actions).then((done) => { if (!done) toast.show(SAVE_FAILED_TEXT); });
      router.replace(`/order/${res.id}` as Href);
    } catch (err) {
      setError(err instanceof ApiError && err.code === 'COMMISSION_RATE_MISSING' ? t(err.message) : tText(t, tourErrorText(err, 'Rezervasyon yapılamadı.')));
    } finally {
      setBuying(false);
    }
  }

  function addToCart() {
    if (!departure || !formOk()) return;
    if (!user) { toLogin(); return; }
    const item = tourCartItem(tour, departure, travellers, singleRooms, { phone, email }, total);
    if (!cart.add({ ...item, detail: [departureText(departure, locale), t('{count} kişi', { count: travellers.length }), tour.agencyName].join(', ') })) { toast.show(ADD_FAILED_TEXT); return; }
    afterOrder().forEach((a, k) => setPending(tourTravellerKey(departure.id, k), a));
    dropFormDraft(draftKey);
    toast.show(addedToast(tour.title, t));
    router.push('/cart' as Href);
  }

  const where = t('{city} kalkışlı, {duration}', { city: tour.departureCity, duration: durationLabel(t, tour.days, tour.nights) });
  return (
    <View style={s.stack}>
      {photo ? <Image source={{ uri: photo }} style={s.cover} contentFit="cover" accessibilityLabel={tour.title} /> : null}
      {photo && tour.photoCredits?.[0]?.trim() ? <Muted>{t('Fotoğraf: {credit}', { credit: tour.photoCredits[0].trim().replace(/^Foto[gğ]raf:\s*/i, '') })}</Muted> : null}
      <Muted>{`${where}${tour.places.length ? `, ${tour.places.join(', ')}` : ''}`}</Muted>
      <Muted>{`${t('Düzenleyen:')} ${tour.agencyName}${tour.tursabNumber ? `, ${t('TÜRSAB belge no')} ${tour.tursabNumber}` : ''}`}</Muted>
      {tour.departures.length > 0 ? (
        <>
          <Text style={s.p}>{t('Kişi başı en az {price}', { price: formatTry(Math.min(...tour.departures.map((d) => d.priceAdult ?? tour.priceAdult)), locale) })}</Text>
          <Muted>{`${t('En yakın kalkış: {date}', { date: departureText(tour.departures[0], locale) })}, ${tour.departures[0].free > 0 ? t('{count} boş yer', { count: tour.departures[0].free }) : t('Dolu')}`}</Muted>
        </>
      ) : null}
      <SourceLanguageNote by="agency" />
      <Text style={s.p}>{tour.summary}</Text>
      {tour.description ? <Muted>{tour.description}</Muted> : null}
      {tour.plan.length > 0 ? <Text style={s.h2} accessibilityRole="header">{t('Program')}</Text> : null}
      {tour.plan.map((p) => (
        <View key={p.day}>
          <Text style={s.h3}>{t('{n}. gün: {title}', { n: p.day, title: p.title })}</Text>
          {p.text ? <Muted>{p.text}</Muted> : null}
          {dayMealsText(t, p) ? <Muted>{dayMealsText(t, p)}</Muted> : null}
        </View>
      ))}
      {tour.included.length > 0 ? <><Text style={s.h2} accessibilityRole="header">{t('Fiyata dahil')}</Text>{tour.included.map((x) => <Muted key={x}>{`• ${x}`}</Muted>)}</> : null}
      {tour.excluded.length > 0 ? <><Text style={s.h2} accessibilityRole="header">{t('Fiyata dahil değil')}</Text>{tour.excluded.map((x) => <Muted key={x}>{`• ${x}`}</Muted>)}</> : null}
      <Text style={s.h2} accessibilityRole="header">{t('Bilmeniz gerekenler')}</Text>
      {tour.meetingPoint ? <Muted>{t('Buluşma noktası: {place}', { place: tour.meetingPoint })}</Muted> : null}
      {/* y7 #11: our own bus search to the departure city on the departure day, nothing invented */}
      {(departure ?? tour.departures[0]) ? (
        <Tap accessibilityRole="link" testID="tour-get-there" style={{ minHeight: 44, justifyContent: 'center' }}
          onPress={() => router.push(`/bus?${new URLSearchParams({ to: tour.departureCity, date: (departure ?? tour.departures[0]).date }).toString()}` as Href)}>
          <Text style={[s.p, { textDecorationLine: 'underline', fontWeight: '600' }]}>{t('Buluşma yerine nasıl giderim? {city} otobüslerine bakın', { city: tour.departureCity })}</Text>
        </Tap>
      ) : null}
      {tour.languages ? <Muted>{t('Rehberlik dili: {languages}', { languages: tour.languages })}</Muted> : null}
      {tour.accessibilityNote ? <Muted>{t('Erişilebilirlik: {note}', { note: tour.accessibilityNote })}</Muted> : null}
      <Muted>{freeCancelLabel(t, departure?.freeCancelUntil, tour.freeCancelDays, locale)}</Muted>
      <Muted>{t(AGENCY_CANCEL_NOTE)}</Muted>
      {insuranceLine(t, tour.insurance) ? <Muted>{`${insuranceLine(t, tour.insurance)}. ${t(INSURANCE_SCOPE_TEXT)}`}</Muted> : null}
      <Muted>{mealCountsText(t, mealCounts(tour.plan))}</Muted>
      {buyerFactLines(t, tour.facts, (departure ?? tour.departures[0])?.capacity, tour.nights).map((line) => <Muted key={line}>{line}</Muted>)}
      <Muted>{t(COMPLAINT_ROUTE_TEXT)}</Muted>

      <Text style={s.h2} accessibilityRole="header">{t('Rezervasyon')}</Text>
      {tour.departures.length === 0 ? <Muted>{t('Şu anda satışta kalkış tarihi yok.')}</Muted> : null}
      {tour.departures.map((d) => (
        <Tap key={d.id} onPress={() => setDepartureId(d.id)} accessibilityRole="radio" accessibilityState={{ selected: d.id === departureId }}
          style={[s.dep, d.id === departureId && s.chipOn]}>
          <Text style={s.p}>{`${departureText(d, locale)}${d.state === 'GUARANTEED' ? `, ${t(DEPARTURE_STATE_LABEL.GUARANTEED)}` : ''}${d.freeCancelUntil && d.freeCancelUntil < istanbulToday() ? `, ${t('ücretsiz iptal artık yok')}` : ''}`}</Text>
          <Muted>{d.free > 0 ? t('{count} boş yer', { count: d.free }) : t('Dolu')}</Muted>
        </Tap>
      ))}
      {departure ? (
        <>
          {/* the choice already says "Kesin hareket" for a certain departure: not twice (D127) */}
          {(departure.state === 'GUARANTEED' ? [] : departureMinimumLines(departure, t, (d) => dayMonthYearText(d, locale))).map((line) => <Muted key={line}>{line}</Muted>)}
          {travellers.map((x, i) => (
            <TravellerFields key={i} i={i} tr={x} all={travellers} departureDate={departure.date} errors={errors[i] ?? {}}
              onChange={(nt) => setTravellers((l) => l.map((y, k) => (k === i ? nt : y)))}
              saved={saved} save={stateAt(i)} usedIds={usedElsewhere(chipIds, i)}
              onSave={(st) => setSaveState((l) => { const next = [...l]; next[i] = st; return next; })} />
          ))}
          <View style={s.row}>
            <Button title={t('Katılımcı ekle')} kind="secondary" disabled={travellers.length >= Math.min(20, departure.free)}
              onPress={() => setTravellers((l) => {
                // i2: participant 2.. take the further guests typed on the hotel page of the same plan (names only)
                const g = planGuestNames(cart.items, user)[l.length - 1];
                return [...l, { ...EMPTY_TRAVELLER, ...(g ? { firstName: g.firstName, lastName: g.lastName } : {}) }];
              })} />
            {travellers.length > 1 ? (
              <Button title={t('Son katılımcıyı çıkar')} kind="secondary"
                onPress={() => { setTravellers((l) => l.slice(0, -1)); setSaveState((l) => l.slice(0, travellers.length - 1)); }} />
            ) : null}
          </View>
          {tour.singleSupplement != null ? (
            <>
              <Text style={s.p}>{t('Tek kişilik oda (oda başı {price} fark)', { price: formatTry(tour.singleSupplement, locale) })}</Text>
              <Muted>{t('İşaretlemediğiniz katılımcılar iki kişilik odada kalır.')}</Muted>
              {travellers.map((x, i) => (x.birthDate && needsGuardian(x.birthDate, departure.date) ? null : (
                <Tap key={i} accessibilityRole="checkbox" accessibilityState={{ checked: !!x.singleRoom }} style={[s.dep, x.singleRoom && s.chipOn]}
                  onPress={() => setTravellers((l) => l.map((y, k) => (k === i ? { ...y, singleRoom: !y.singleRoom } : y)))}>
                  <Text style={s.p}>{`${x.singleRoom ? '☑' : '☐'} ${t('{name} tek kişilik odada kalır', { name: `${x.firstName} ${x.lastName}`.trim() || t('{n}. katılımcı', { n: i + 1 }) })}`}</Text>
                </Tap>
              )))}
            </>
          ) : null}
          <Field label={t('İletişim telefonu')} value={phone} keyboardType="phone-pad" autoComplete="tel" onChangeText={setPhone} />
          <Field label={t('E-posta')} value={email} keyboardType="email-address" autoCapitalize="none" autoComplete="email" onChangeText={setEmail} />
          <FieldError message={contactError} />
          <Text style={s.p}>{freeCancelLabel(t, departure.freeCancelUntil, tour.freeCancelDays, locale)}</Text>
          {total != null ? <Text style={s.p}>{t('Toplam {price}, vergiler dahil', { price: formatTry(total, locale) })}</Text> : null}
          <Muted>{t(TOUR_KVKK_NOTE)}</Muted>
          <Tap accessibilityRole="link" onPress={() => router.push('/yasal/gizlilik' as Href)} style={s.link}>
            <Text style={s.linkText}>{t(PRIVACY_LINK_TEXT)}</Text>
          </Tap>
          <ErrorBanner message={error} />
          <Button title={t('Sepete ekle')} onPress={addToCart} disabled={buying || departure.free === 0} />
          <Button title={t('Rezervasyon yap')} kind="secondary" onPress={() => void buy()} loading={buying} disabled={buying || departure.free === 0} />
        </>
      ) : null}
    </View>
  );
}

const makeStyles = ({ color, type }: Theme) => StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surface },
  content: { padding: space.xl, gap: space.lg },
  stack: { gap: space.md },
  cover: { width: '100%', aspectRatio: 16 / 9, borderRadius: 12 },
  h2: { ...type.titleMd, color: color.onSurface, marginTop: space.md },
  h3: { ...type.bodyMd, color: color.onSurface, fontWeight: '600' },
  p: { ...type.bodyMd, color: color.onSurface },
  box: { gap: space.sm, borderWidth: 1, borderColor: color.outlineVariant, borderRadius: 12, padding: space.lg },
  guardian: { gap: space.sm, backgroundColor: color.surfaceLow, borderRadius: 8, padding: space.md },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: { minHeight: 44, justifyContent: 'center', paddingHorizontal: space.md, borderRadius: 22, borderWidth: 1, borderColor: color.outlineVariant },
  chipOn: { borderColor: color.primary, borderWidth: 2 },
  chipText: { ...type.bodyMd, color: color.onSurface },
  link: { minHeight: 44, justifyContent: 'center' },
  linkText: { ...type.bodyMd, color: color.primary, fontWeight: '600', textDecorationLine: 'underline' },
  dep: { minHeight: 44, padding: space.md, borderRadius: 8, borderWidth: 1, borderColor: color.outlineVariant, gap: 2 },
});
