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
import { tourApi, tourPhotoSrc } from '@/features/tours/api';
import {
  AGENCY_CANCEL_NOTE, DEPARTURE_STATE_LABEL, EMPTY_TRAVELLER, cancelTermsText, departurePrice, departureText, durationText,
  formatTry, isoFromTr, needsGuardian, partyTotal, tourErrorText, tourOrderRequest, validateTravellers,
  type PublicTour, type Traveller, type TravellerErrors,
} from '@/features/tours/tours';
import { space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles } from '@/theme/ThemeContext';

/** DECISIONS-3112 8.3 and 8.4 tour detail and booking (twin of the web page /turlar/[id]). */
export default function TourDetail() {
  const router = useRouter();
  const s = useStyles(makeStyles);
  const { id } = useLocalSearchParams<{ id: string }>();
  const state = useAsync(() => tourApi.get(id).catch((e) => {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }), [id]);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/turlar' as Href));
  return (
    <View style={s.root}>
      <Stack.Screen options={{ headerShown: false }} />
      <AppHeader title={state.data?.title ?? 'Tur'} onBack={back} />
      <ScrollView style={s.root} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        <AsyncView<PublicTour | null> state={state} isEmpty={(d) => !d} emptyText="Bu tur yayında değil.">
          {(tour) => (tour ? <Body tour={tour} /> : null)}
        </AsyncView>
      </ScrollView>
    </View>
  );
}

function TravellerFields({ i, t, birthText, all, departureDate, errors, onChange, onBirth }: {
  i: number; t: Traveller; birthText: string; all: Traveller[]; departureDate: string; errors: TravellerErrors;
  onChange: (t: Traveller) => void; onBirth: (text: string) => void;
}) {
  const s = useStyles(makeStyles);
  const minor = !!t.birthDate && needsGuardian(t.birthDate, departureDate);
  const adults = all.map((x, k) => ({ x, k })).filter(({ x, k }) => k !== i && x.birthDate && !needsGuardian(x.birthDate, departureDate));
  return (
    <View style={s.box}>
      <Text style={s.h3} accessibilityRole="header">{`${i + 1}. katılımcı`}</Text>
      <Field label="Ad" value={t.firstName} onChangeText={(v) => onChange({ ...t, firstName: v })} autoComplete="given-name" />
      <FieldError message={errors.firstName} />
      <Field label="Soyad" value={t.lastName} onChangeText={(v) => onChange({ ...t, lastName: v })} autoComplete="family-name" />
      <FieldError message={errors.lastName} />
      <View style={s.row}>
        {(['TCKN', 'PASSPORT'] as const).map((k) => (
          <Tap key={k} onPress={() => onChange({ ...t, identityType: k })} accessibilityRole="radio" accessibilityState={{ selected: t.identityType === k }}
            style={[s.chip, t.identityType === k && s.chipOn]}>
            <Text style={s.chipText}>{k === 'TCKN' ? 'T.C. kimlik' : 'Pasaport'}</Text>
          </Tap>
        ))}
      </View>
      <Field label={t.identityType === 'TCKN' ? 'T.C. kimlik numarası' : 'Pasaport numarası'} value={t.identityNumber}
        keyboardType={t.identityType === 'TCKN' ? 'number-pad' : 'default'} onChangeText={(v) => onChange({ ...t, identityNumber: v })} />
      <FieldError message={errors.identityNumber} />
      {t.identityType === 'PASSPORT' ? (
        <>
          <Field label="Uyruk (ülke kodu, örneğin DE)" value={t.nationality ?? ''} maxLength={2} autoCapitalize="characters"
            onChangeText={(v) => onChange({ ...t, nationality: v })} />
          <FieldError message={errors.nationality} />
        </>
      ) : null}
      <Field label="Doğum tarihi (GG.AA.YYYY)" value={birthText} keyboardType="numbers-and-punctuation" onChangeText={onBirth} />
      <FieldError message={errors.birthDate} />
      {minor ? (
        <View style={s.guardian}>
          <Muted>Bu katılımcı kalkış günü 18 yaşından küçük. Veli bilgisi gerekir.</Muted>
          {adults.length > 0 ? (
            <View style={s.row}>
              {adults.map(({ x, k }) => (
                <Tap key={k} onPress={() => onChange({ ...t, guardianOf: t.guardianOf === k + 1 ? null : k + 1 })} accessibilityRole="radio"
                  accessibilityState={{ selected: t.guardianOf === k + 1 }} style={[s.chip, t.guardianOf === k + 1 && s.chipOn]}>
                  <Text style={s.chipText}>{`Veli: ${`${x.firstName} ${x.lastName}`.trim() || `${k + 1}. katılımcı`}`}</Text>
                </Tap>
              ))}
            </View>
          ) : null}
          <FieldError message={errors.guardianOf} />
          {t.guardianOf == null ? (
            <>
              <Field label="Veli adı soyadı" value={t.guardianName ?? ''} onChangeText={(v) => onChange({ ...t, guardianName: v })} />
              <FieldError message={errors.guardianName} />
            </>
          ) : null}
          <Field label="Veli telefonu" value={t.guardianPhone ?? ''} keyboardType="phone-pad" onChangeText={(v) => onChange({ ...t, guardianPhone: v })} />
          <FieldError message={errors.guardianPhone} />
        </View>
      ) : null}
    </View>
  );
}

function Body({ tour }: { tour: PublicTour }) {
  const router = useRouter();
  const s = useStyles(makeStyles);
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
    ? partyTotal(departurePrice(tour, departure), travellers.map((t) => t.birthDate), departure.date, singleRooms) : null),
  [tour, departure, travellers, singleRooms]);
  const photo = tourPhotoSrc(tour.photoUrls[0]);

  async function buy() {
    if (!departure) return;
    const today = new Date().toISOString().slice(0, 10);
    const e = validateTravellers(travellers, departure.date, today, { minAge: tour.minAge, maxAge: tour.maxAge });
    setErrors(e);
    const ok = /^\+?[0-9 ()-]{10,20}$/.test(phone.trim()) && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim());
    setContactError(ok ? null : 'Geçerli bir telefon numarası ve e-posta adresi yazın.');
    if (e.some((x) => Object.keys(x).length > 0) || !ok) return;
    if (!user) { router.push('/login' as Href); return; }
    setBuying(true);
    setError(null);
    try {
      const res = await tourApi.order(tourOrderRequest(departure.id, travellers, singleRooms, { phone, email }));
      router.replace(`/order/${res.id}` as Href);
    } catch (err) {
      setError(err instanceof ApiError && err.code === 'COMMISSION_RATE_MISSING' ? err.message : tourErrorText(err, 'Rezervasyon yapılamadı.'));
    } finally {
      setBuying(false);
    }
  }

  return (
    <View style={s.stack}>
      {photo ? <Image source={{ uri: photo }} style={s.cover} contentFit="cover" accessibilityLabel={tour.title} /> : null}
      <Muted>{`${tour.departureCity} kalkışlı, ${durationText(tour.days, tour.nights)}${tour.places.length ? `, ${tour.places.join(', ')}` : ''}`}</Muted>
      <Muted>{`Düzenleyen: ${tour.agencyName}${tour.tursabNumber ? `, TÜRSAB belge no ${tour.tursabNumber}` : ''}`}</Muted>
      <Text style={s.p}>{tour.summary}</Text>
      {tour.description ? <Muted>{tour.description}</Muted> : null}
      {tour.plan.length > 0 ? <Text style={s.h2} accessibilityRole="header">Program</Text> : null}
      {tour.plan.map((p) => (
        <View key={p.day}>
          <Text style={s.h3}>{`${p.day}. gün: ${p.title}`}</Text>
          {p.text ? <Muted>{p.text}</Muted> : null}
        </View>
      ))}
      {tour.included.length > 0 ? <><Text style={s.h2} accessibilityRole="header">Fiyata dahil</Text>{tour.included.map((x) => <Muted key={x}>{`• ${x}`}</Muted>)}</> : null}
      {tour.excluded.length > 0 ? <><Text style={s.h2} accessibilityRole="header">Fiyata dahil değil</Text>{tour.excluded.map((x) => <Muted key={x}>{`• ${x}`}</Muted>)}</> : null}
      <Text style={s.h2} accessibilityRole="header">Bilmeniz gerekenler</Text>
      {tour.meetingPoint ? <Muted>{`Buluşma noktası: ${tour.meetingPoint}`}</Muted> : null}
      {tour.languages ? <Muted>{`Rehberlik dili: ${tour.languages}`}</Muted> : null}
      {tour.accessibilityNote ? <Muted>{`Erişilebilirlik: ${tour.accessibilityNote}`}</Muted> : null}
      <Muted>{cancelTermsText(tour.freeCancelDays)}</Muted>
      <Muted>{AGENCY_CANCEL_NOTE}</Muted>

      <Text style={s.h2} accessibilityRole="header">Rezervasyon</Text>
      {tour.departures.length === 0 ? <Muted>Şu anda satışta kalkış tarihi yok.</Muted> : null}
      {tour.departures.map((d) => (
        <Tap key={d.id} onPress={() => setDepartureId(d.id)} accessibilityRole="radio" accessibilityState={{ selected: d.id === departureId }}
          style={[s.dep, d.id === departureId && s.chipOn]}>
          <Text style={s.p}>{`${departureText(d)}${d.state === 'GUARANTEED' ? `, ${DEPARTURE_STATE_LABEL.GUARANTEED}` : ''}`}</Text>
          <Muted>{d.free > 0 ? `${d.free} boş yer` : 'Dolu'}</Muted>
        </Tap>
      ))}
      {departure ? (
        <>
          {travellers.map((t, i) => (
            <TravellerFields key={i} i={i} t={t} birthText={birthTexts[i] ?? ''} all={travellers} departureDate={departure.date} errors={errors[i] ?? {}}
              onChange={(nt) => setTravellers((l) => l.map((x, k) => (k === i ? nt : x)))}
              onBirth={(text) => {
                setBirthTexts((l) => l.map((x, k) => (k === i ? text : x)));
                setTravellers((l) => l.map((x, k) => (k === i ? { ...x, birthDate: isoFromTr(text) } : x)));
              }} />
          ))}
          <View style={s.row}>
            <Button title="Katılımcı ekle" kind="secondary" disabled={travellers.length >= Math.min(20, departure.free)}
              onPress={() => { setTravellers((l) => [...l, { ...EMPTY_TRAVELLER }]); setBirthTexts((l) => [...l, '']); }} />
            {travellers.length > 1 ? (
              <Button title="Son katılımcıyı çıkar" kind="secondary"
                onPress={() => { setTravellers((l) => l.slice(0, -1)); setBirthTexts((l) => l.slice(0, -1)); }} />
            ) : null}
          </View>
          {tour.singleSupplement != null ? (
            <Field label={`Tek kişilik oda sayısı (oda başı ${formatTry(tour.singleSupplement)} fark)`} value={String(singleRooms)} keyboardType="number-pad"
              onChangeText={(v) => setSingleRooms(Math.max(0, Math.min(travellers.length, Number(v) || 0)))} />
          ) : null}
          <Field label="İletişim telefonu" value={phone} keyboardType="phone-pad" autoComplete="tel" onChangeText={setPhone} />
          <Field label="E-posta" value={email} keyboardType="email-address" autoCapitalize="none" autoComplete="email" onChangeText={setEmail} />
          <FieldError message={contactError} />
          {total != null ? <Text style={s.p}>{`Toplam ${formatTry(total)}, vergiler dahil`}</Text> : null}
          <ErrorBanner message={error} />
          <Button title="Rezervasyon yap" onPress={() => void buy()} loading={buying} disabled={buying || departure.free === 0} />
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
