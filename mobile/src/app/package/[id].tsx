import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { subHeading } from '@/components/a11y';
import { Image } from 'expo-image';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { ApiError } from '@/api';
import { AppHeader } from '@/components/AppHeader';
import { AsyncView, Button, ErrorBanner, Muted } from '@/components/ui';
import { CoverCredit } from '@/components/CoverCredit';
import { DateField } from '@/components/DateField';
import { PhotoFallback } from '@/components/PhotoFallback';
import { Stepper } from '@/components/Stepper';
import { packageCoverUrl } from '@/components/packages/PackageCard';
import { useAsync } from '@/features/useAsync';
import { useCart } from '@/features/cart/CartContext';
import { usePlan } from '@/features/plan/PlanContext';
import { hotelsApi } from '@/features/hotels/api';
import { packagesApi } from '@/features/packages/api';
import { isoDate, istanbulTodayIso, parseIsoDate } from '@/features/dates';
import {
  creatorText, includedLines, inBounds, maxAdultsFor, nightsText, PACKAGE_INCLUDED_TITLE, PACKAGE_PLAN_BUTTON, PACKAGE_PRICE_NOTE,
  presetFrom, startBounds, stayFor, tagFrom, type CuratedPackage,
} from '@/features/packages/curatedPackages';
import {
  clampAdults, firstStart, PACKAGE_DATE_UNAVAILABLE_TEXT, PACKAGE_NO_DATE_TEXT, PACKAGE_NOT_FOUND_TEXT, stayCheck, stayFromText,
} from '@/features/packages/packagePlan';
import { dayMonthText, PLAN_CALENDAR_DAYS } from '@/features/plan/plan';
import { space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';
import { ApproxForeign } from '@/i18n/ForeignPrice';

/** D118 package detail (contract section 7). A missing or unpublished package shows the not-found state. */
export default function PackageDetail() {
  const router = useRouter();
  const s = useStyles(makeStyles);
  const { t } = useT();
  const { id } = useLocalSearchParams<{ id: string }>();
  const state = useAsync(() => packagesApi.get(id).catch((e) => {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }), [id]);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/packages' as Href));
  return (
    <View style={s.root}>
      <Stack.Screen options={{ headerShown: false }} />
      <AppHeader title={state.data?.title ?? t('Hazır paket')} onBack={back} />
      <ScrollView style={s.root} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        <AsyncView<CuratedPackage | null> state={state} isEmpty={(d) => !d} emptyText={t(PACKAGE_NOT_FOUND_TEXT)}>
          {(pkg) => (pkg ? <Body pkg={pkg} /> : null)}
        </AsyncView>
        {!state.loading && !state.error && !state.data ? <Button title={t('Tüm paketler')} kind="secondary" onPress={() => router.replace('/packages' as Href)} /> : null}
      </ScrollView>
    </View>
  );
}

function Body({ pkg }: { pkg: CuratedPackage }) {
  const router = useRouter();
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const { t, locale } = useT();
  const { startPackagePlan } = usePlan();
  const cart = useCart();
  const [today] = useState(() => istanbulTodayIso());
  const bounds = useMemo(() => startBounds(pkg, today), [pkg, today]);
  const mode = pkg.transport.mode;
  const [adults, setAdults] = useState(() => clampAdults(2, mode));
  const calendar = useAsync(
    () => hotelsApi.calendar(pkg.hotel.id, { from: bounds?.min ?? today, days: PLAN_CALENDAR_DAYS, adults }),
    [pkg.hotel.id, bounds?.min, adults], !!bounds,
  );
  const days = useMemo(() => calendar.data ?? [], [calendar.data]);
  // Until the traveller picks a date, the first start whose whole stay is free is preselected (derived, no effect).
  const [picked, setPicked] = useState<string | null>(null);
  const autoStart = useMemo(
    () => (calendar.data ? firstStart(calendar.data, bounds, pkg.nights) : bounds?.min ?? null),
    [calendar.data, bounds, pkg.nights],
  );
  const start = picked ?? autoStart;
  const check = start ? stayCheck(days, start, pkg.nights) : null;
  const full = check?.state === 'full';
  const stay = start ? stayFor(start, pkg.nights) : null;
  const cover = packageCoverUrl(pkg);
  const minDate = bounds ? parseIsoDate(bounds.min) : null;

  const onDate = (d: Date) => {
    const iso = isoDate(d);
    setPicked(bounds && iso > bounds.max ? bounds.max : bounds && iso < bounds.min ? bounds.min : iso);
  };
  const plan = () => {
    if (!stay || !start || !inBounds(start, bounds) || full) return;
    startPackagePlan({
      hotel: { id: pkg.hotel.id, name: pkg.hotel.name, city: pkg.city },
      checkIn: stay.checkIn, checkOut: stay.checkOut, adults, preset: presetFrom(pkg),
    });
    cart.setPackageTag(tagFrom(pkg), pkg.hotel.name);
    router.push(`/plan/hotel/${pkg.hotel.id}?${new URLSearchParams({ adults: String(adults), checkIn: stay.checkIn, checkOut: stay.checkOut })}` as Href);
  };

  return (
    <View style={s.body}>
      <View style={s.photoCard}>
        {cover ? <Image source={{ uri: cover }} accessibilityLabel={pkg.hotel.name} contentFit="cover" style={s.cover} /> : <PhotoFallback style={s.cover} />}
        {cover ? <CoverCredit credit={pkg.hotel.coverCredit} /> : null}
        <View style={s.cardBody}>
          <Text {...subHeading} style={[type.headlineMd, { color: color.onSurface }]}>{pkg.title}</Text>
          <Text style={[type.labelSm, { color: color.onSurfaceVariant }]}>{creatorText(pkg, t)}</Text>
          <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{`${pkg.city} · ${nightsText(pkg.nights, t)}`}</Text>
          <Text style={[type.bodyMd, { color: color.onSurface }]}>{pkg.summary}</Text>
          {pkg.description ? <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{pkg.description}</Text> : null}
        </View>
      </View>

      <View style={s.card}>
        <Text {...subHeading} style={[type.titleMd, { color: color.onSurface }]}>{t(PACKAGE_INCLUDED_TITLE)}</Text>
        {includedLines(pkg, t).map((line) => (
          <View key={line} style={s.line}>
            <MaterialCommunityIcons name="check" size={18} color={color.primary} accessibilityElementsHidden importantForAccessibility="no" />
            <Text style={[type.bodyMd, { color: color.onSurface, flex: 1 }]}>{line}</Text>
          </View>
        ))}
      </View>

      <View style={s.card}>
        <Text {...subHeading} style={[type.titleMd, { color: color.onSurface }]}>{t('Tarih ve kişi')}</Text>
        {!bounds || !minDate ? <Muted>{t(PACKAGE_NO_DATE_TEXT)}</Muted> : (
          <>
            <DateField label={t('Giriş tarihi')} value={parseIsoDate(start ?? bounds.min) ?? minDate} minimumDate={minDate} onChange={onDate} />
            {stay ? <Text style={[type.monoMd, { color: color.onSurface }]}>{`${dayMonthText(stay.checkIn, t)} - ${dayMonthText(stay.checkOut, t)} · ${nightsText(pkg.nights, t)}`}</Text> : null}
            {bounds.max ? <Muted>{t('Son giriş tarihi: {date}', { date: dayMonthText(bounds.max, t) })}</Muted> : null}
            <Stepper label={t('Yetişkin')} value={adults} min={1} max={maxAdultsFor(mode)} onChange={(n) => setAdults(clampAdults(n, mode))} />
            {full ? <ErrorBanner message={t(PACKAGE_DATE_UNAVAILABLE_TEXT)} /> : null}
            {check?.state === 'ok' && check.total != null ? <Text style={[type.titleMd, { color: color.onSurface }]}>{stayFromText(check.total, t, locale)}</Text> : null}
            {check?.state === 'ok' && check.total != null ? <ApproxForeign amount={check.total} /> : null}
            <Muted>{t(PACKAGE_PRICE_NOTE)}</Muted>
            <Button title={t(PACKAGE_PLAN_BUTTON)} disabled={!start || full} onPress={plan} />
          </>
        )}
      </View>
    </View>
  );
}

const makeStyles = ({ color, radius, card }: Theme) => StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surface },
  content: { padding: space.xl, gap: space.lg },
  body: { gap: space.lg },
  photoCard: { backgroundColor: card.backgroundColor, borderWidth: card.borderWidth, borderColor: card.borderColor, borderRadius: radius.lg, overflow: 'hidden' },
  cover: { width: '100%', aspectRatio: 16 / 9 },
  cardBody: { padding: space.lg, gap: space.xs },
  card: { backgroundColor: card.backgroundColor, borderWidth: card.borderWidth, borderColor: card.borderColor, borderRadius: radius.lg, padding: space.lg, gap: space.md },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
});
