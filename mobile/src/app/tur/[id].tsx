import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Stack, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { ApiError } from '@/api';
import { AppHeader } from '@/components/AppHeader';
import { AsyncView, Button, ErrorBanner, Field, FieldError, Muted } from '@/components/ui';
import { Tap } from '@/components/Tap';
import { useAuth } from '@/features/auth/AuthContext';
import { useAsync } from '@/features/useAsync';
import { useT } from '@/i18n/LanguageContext';
import { tourApi, tourPhotoSrc } from '@/features/tours/api';
import {
  AGENCY_CANCEL_NOTE, DEPARTURE_STATE_LABEL, EMPTY_TRAVELLER, cancelTermsLabel, departurePrice, departureText, durationLabel,
  formatTry, isoFromTr, needsGuardian, partyTotal, tourErrorText, tourOrderRequest, validateTravellers,
  type PublicTour, type Translate, type Traveller, type TravellerErrors,
} from '@/features/tours/tours';
import { space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles } from '@/theme/ThemeContext';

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

function TravellerFields({ i, tr, birthText, all, departureDate, errors, onChange, onBirth }: {
  i: number; tr: Traveller; birthText: string; all: Traveller[]; departureDate: string; errors: TravellerErrors;
  onChange: (t: Traveller) => void; onBirth: (text: string) => void;
}) {
  const s = useStyles(makeStyles);
  const { t } = useT();
  const err = (m: string | undefined) => (m ? t(m) : null);
  const minor = !!tr.birthDate && needsGuardian(tr.birthDate, departureDate);
  const adults = all.map((x, k) => ({ x, k })).filter(({ x, k }) => k !== i && x.birthDate && !needsGuardian(x.birthDate, departureDate));
  return (
    <View style={s.box}>
      <Text style={s.h3} accessibilityRole="header">{t('{n}. katılımcı', { n: i + 1 })}</Text>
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
          <Field label={t('Uyruk (ülke kodu, örneğin DE)')} value={tr.nationality ?? ''} maxLength={2} autoCapitalize="characters"
            onChangeText={(v) => onChange({ ...tr, nationality: v })} />
          <FieldError message={err(errors.nationality)} />
        </>
      ) : null}
      <Field label={t('Doğum tarihi (GG.AA.YYYY)')} value={birthText} keyboardType="numbers-and-punctuation" onChangeText={onBirth} />
      <FieldError message={err(errors.birthDate)} />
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
          <Field label={t('Veli telefonu')} value={tr.guardianPhone ?? ''} keyboardType="phone-pad" onChangeText={(v) => onChange({ ...tr, guardianPhone: v })} />
          <FieldError message={err(errors.guardianPhone)} />
        </View>
      ) : null}
    </View>
  );
}

function Body({ tour }: { tour: PublicTour }) {
  const router = useRouter();
  const s = useStyles(makeStyles);
  const { t } = useT();
  const { user } = useAuth();
  const [departureId, setDepartureId] = useState<string | null>(tour.departures[0]?.id ?? null);
  const [travellers, setTravellers] = useState<Traveller[]>([{ ...EMPTY_TRAVELLER }]);
  const [birthTexts, setBirthTexts] = useState<string[]>(['']);
  const [singleRooms, setSingleRooms] = useState(0);
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState(user?.email ?? '');
  const [errors, setErrors] = useState<TravellerErrors[]>([]);
  const [contactError, setContactError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [buying, setBuying] = useState(false);
  const departure = tour.departures.find((d) => d.id === departureId) ?? null;
  const total = useMemo(() => (departure
    ? partyTotal(departurePrice(tour, departure), travellers.map((x) => x.birthDate), departure.date, singleRooms) : null),
  [tour, departure, travellers, singleRooms]);
  const photo = tourPhotoSrc(tour.photoUrls[0]);

  async function buy() {
    if (!departure) return;
    const today = new Date().toISOString().slice(0, 10);
    const e = validateTravellers(travellers, departure.date, today, { minAge: tour.minAge, maxAge: tour.maxAge });
    setErrors(e);
    const ok = /^\+?[0-9 ()-]{10,20}$/.test(phone.trim()) && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim());
    setContactError(ok ? null : t('Geçerli bir telefon numarası ve e-posta adresi yazın.'));
    if (e.some((x) => Object.keys(x).length > 0) || !ok) return;
    if (!user) { router.push('/login' as Href); return; }
    setBuying(true);
    setError(null);
    try {
      const res = await tourApi.order(tourOrderRequest(departure.id, travellers, singleRooms, { phone, email }));
      router.replace(`/order/${res.id}` as Href);
    } catch (err) {
      setError(err instanceof ApiError && err.code === 'COMMISSION_RATE_MISSING' ? t(err.message) : tText(t, tourErrorText(err, 'Rezervasyon yapılamadı.')));
    } finally {
      setBuying(false);
    }
  }

  const where = t('{city} kalkışlı, {duration}', { city: tour.departureCity, duration: durationLabel(t, tour.days, tour.nights) });
  return (
    <View style={s.stack}>
      {photo ? <Image source={{ uri: photo }} style={s.cover} contentFit="cover" accessibilityLabel={tour.title} /> : null}
      <Muted>{`${where}${tour.places.length ? `, ${tour.places.join(', ')}` : ''}`}</Muted>
      <Muted>{`${t('Düzenleyen:')} ${tour.agencyName}${tour.tursabNumber ? `, ${t('TÜRSAB belge no')} ${tour.tursabNumber}` : ''}`}</Muted>
      <Text style={s.p}>{tour.summary}</Text>
      {tour.description ? <Muted>{tour.description}</Muted> : null}
      {tour.plan.length > 0 ? <Text style={s.h2} accessibilityRole="header">{t('Program')}</Text> : null}
      {tour.plan.map((p) => (
        <View key={p.day}>
          <Text style={s.h3}>{t('{n}. gün: {title}', { n: p.day, title: p.title })}</Text>
          {p.text ? <Muted>{p.text}</Muted> : null}
        </View>
      ))}
      {tour.included.length > 0 ? <><Text style={s.h2} accessibilityRole="header">{t('Fiyata dahil')}</Text>{tour.included.map((x) => <Muted key={x}>{`• ${x}`}</Muted>)}</> : null}
      {tour.excluded.length > 0 ? <><Text style={s.h2} accessibilityRole="header">{t('Fiyata dahil değil')}</Text>{tour.excluded.map((x) => <Muted key={x}>{`• ${x}`}</Muted>)}</> : null}
      <Text style={s.h2} accessibilityRole="header">{t('Bilmeniz gerekenler')}</Text>
      {tour.meetingPoint ? <Muted>{t('Buluşma noktası: {place}', { place: tour.meetingPoint })}</Muted> : null}
      {tour.languages ? <Muted>{t('Rehberlik dili: {languages}', { languages: tour.languages })}</Muted> : null}
      {tour.accessibilityNote ? <Muted>{t('Erişilebilirlik: {note}', { note: tour.accessibilityNote })}</Muted> : null}
      <Muted>{cancelTermsLabel(t, tour.freeCancelDays)}</Muted>
      <Muted>{t(AGENCY_CANCEL_NOTE)}</Muted>

      <Text style={s.h2} accessibilityRole="header">{t('Rezervasyon')}</Text>
      {tour.departures.length === 0 ? <Muted>{t('Şu anda satışta kalkış tarihi yok.')}</Muted> : null}
      {tour.departures.map((d) => (
        <Tap key={d.id} onPress={() => setDepartureId(d.id)} accessibilityRole="radio" accessibilityState={{ selected: d.id === departureId }}
          style={[s.dep, d.id === departureId && s.chipOn]}>
          <Text style={s.p}>{`${departureText(d)}${d.state === 'GUARANTEED' ? `, ${t(DEPARTURE_STATE_LABEL.GUARANTEED)}` : ''}`}</Text>
          <Muted>{d.free > 0 ? t('{n} boş yer', { n: d.free }) : t('Dolu')}</Muted>
        </Tap>
      ))}
      {departure ? (
        <>
          {travellers.map((x, i) => (
            <TravellerFields key={i} i={i} tr={x} birthText={birthTexts[i] ?? ''} all={travellers} departureDate={departure.date} errors={errors[i] ?? {}}
              onChange={(nt) => setTravellers((l) => l.map((y, k) => (k === i ? nt : y)))}
              onBirth={(text) => {
                setBirthTexts((l) => l.map((y, k) => (k === i ? text : y)));
                setTravellers((l) => l.map((y, k) => (k === i ? { ...y, birthDate: isoFromTr(text) } : y)));
              }} />
          ))}
          <View style={s.row}>
            <Button title={t('Katılımcı ekle')} kind="secondary" disabled={travellers.length >= Math.min(20, departure.free)}
              onPress={() => { setTravellers((l) => [...l, { ...EMPTY_TRAVELLER }]); setBirthTexts((l) => [...l, '']); }} />
            {travellers.length > 1 ? (
              <Button title={t('Son katılımcıyı çıkar')} kind="secondary"
                onPress={() => { setTravellers((l) => l.slice(0, -1)); setBirthTexts((l) => l.slice(0, -1)); }} />
            ) : null}
          </View>
          {tour.singleSupplement != null ? (
            <Field label={t('Tek kişilik oda sayısı (oda başı {price} fark)', { price: formatTry(tour.singleSupplement) })} value={String(singleRooms)} keyboardType="number-pad"
              onChangeText={(v) => setSingleRooms(Math.max(0, Math.min(travellers.length, Number(v) || 0)))} />
          ) : null}
          <Field label={t('İletişim telefonu')} value={phone} keyboardType="phone-pad" autoComplete="tel" onChangeText={setPhone} />
          <Field label={t('E-posta')} value={email} keyboardType="email-address" autoCapitalize="none" autoComplete="email" onChangeText={setEmail} />
          <FieldError message={contactError} />
          {total != null ? <Text style={s.p}>{t('Toplam {price}, vergiler dahil', { price: formatTry(total) })}</Text> : null}
          <ErrorBanner message={error} />
          <Button title={t('Rezervasyon yap')} onPress={() => void buy()} loading={buying} disabled={buying || departure.free === 0} />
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
  dep: { minHeight: 44, padding: space.md, borderRadius: 8, borderWidth: 1, borderColor: color.outlineVariant, gap: 2 },
});
