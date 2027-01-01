import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useCallback, useMemo, useState } from 'react';
import type { ImageStyle, StyleProp } from 'react-native';
import { Image } from 'expo-image';
import { PhotoFallback } from '@/components/PhotoFallback';
import { Stack, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { AppHeader } from '@/components/AppHeader';
import { AsyncView, Button, Muted } from '@/components/ui';
import { Pressable, Tap } from '@/components/Tap';
import { PlaceField } from '@/components/PlaceField';
import { OptionalDateField } from '@/components/OptionalDateField';
import { useAsync } from '@/features/useAsync';
import { useT } from '@/i18n/LanguageContext';
import { ApproxForeign } from '@/i18n/ForeignPrice';
import { tourApi, tourPhotoSrc } from '@/features/tours/api';
import { cardPriceText, durationLabel, formatDate, formatTry, type TourCard } from '@/features/tours/tours';
import {
  DAYS_OPTIONS, EMPTY_FILTERS, SORT_OPTIONS, activeFilterCount, emptyToursText, parseTourFilters, quickMonths, resultCountText,
  tourApiQuery, tourFiltersQuery, type TourFilters,
} from '@/features/tours/tourSearch';
import type { Suggestion } from '@/features/places/fold';
import { isoDate } from '@/features/dates';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles } from '@/theme/ThemeContext';

const PAGE_SIZE = 12;
const fold = (s: string) => s.trim().replace(/İ/g, 'i').replace(/I/g, 'ı').toLocaleLowerCase('tr-TR')
  .replace(/ı/g, 'i').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const toDate = (iso: string): Date | null => (iso ? new Date(`${iso}T12:00:00`) : null);

/**
 * DECISIONS-3112 8.3 "Turlar" with decision D127, finding a tour (twin of the web /turlar): place, departure city, date
 * range with quick months, number of days, price per person and the sort, kept in the screen's params (shareable link,
 * back works). The list is asked once per search; the filters fold behind "Filtrele (n)".
 */
/** Cover photo of a tour card; a missing photo or one that does not load shows the shared placeholder (twin of the web list). */
function TourCover({ src, style }: { src: string | null; style: StyleProp<ImageStyle> }) {
  const [broken, setBroken] = useState(false);
  if (!src || broken) return <PhotoFallback style={style as never} />;
  return <Image accessibilityLabel="" source={{ uri: src }} style={style} contentFit="cover" accessible={false} onError={() => setBroken(true)} />;
}

function Chips<V extends string>({ label, options, value, onChange }: { label: string; options: { value: V; label: string }[]; value: V; onChange: (v: V) => void }) {
  const s = useStyles(makeStyles);
  return (
    <View style={{ gap: space.xs }} accessibilityRole="radiogroup" accessibilityLabel={label}>
      <Text style={s.label}>{label}</Text>
      <View style={s.chips}>
        {options.map((o) => (
          <Pressable key={o.value || 'all'} accessibilityRole="radio" accessibilityState={{ checked: value === o.value }} accessibilityLabel={o.label}
            onPress={() => onChange(o.value)} style={[s.chip, value === o.value && s.chipOn]}>
            <Text style={[s.chipText, value === o.value && s.chipTextOn]}>{o.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export default function ToursScreen() {
  const router = useRouter();
  const s = useStyles(makeStyles);
  const { t, locale } = useT();
  const raw = useLocalSearchParams<Record<string, string>>();
  const applied = useMemo(() => parseTourFilters((k) => (typeof raw[k] === 'string' ? raw[k] : null)), [raw]);
  const key = tourApiQuery(applied, PAGE_SIZE);
  const [draft, setDraft] = useState<TourFilters>(applied);
  const [seen, setSeen] = useState(key);
  if (seen !== key) { setSeen(key); setDraft(applied); } // back and a shared link bring the form along
  const [open, setOpen] = useState(false);
  const state = useAsync(() => tourApi.search(key), [key]);
  const today = isoDate(new Date());
  const months = useMemo(() => quickMonths(today), [today]);
  const set = (patch: Partial<TourFilters>) => setDraft((d) => ({ ...d, ...patch }));
  const places = useAsync(() => tourApi.places().catch(() => []), []);
  const suggest = useCallback(async (q: string): Promise<Suggestion[]> => {
    const text = fold(q);
    return (places.data ?? []).filter((p) => !text || fold(p.name).includes(text)).slice(0, 8)
      .map((p) => ({ key: fold(p.name), title: p.name, value: p.name }));
  }, [places.data]);
  const go = (f: TourFilters) => {
    const q = tourFiltersQuery(f);
    const next: Record<string, string | undefined> = { to: undefined, from: undefined, city: undefined, dateFrom: undefined, dateTo: undefined, days: undefined, maxPrice: undefined, sort: undefined, page: undefined };
    for (const part of q ? q.split('&') : []) { const [k, v] = part.split('='); next[k] = decodeURIComponent(v); }
    router.setParams(next);
    setOpen(false);
  };
  const month = months.find((m) => m.dateFrom === draft.dateFrom && m.dateTo === draft.dateTo)?.dateFrom ?? '';
  const count = activeFilterCount(applied);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/hotels' as Href));
  const total = state.data?.total ?? 0;
  const pages = Math.ceil(total / PAGE_SIZE);
  return (
    <View style={s.root}>
      <Stack.Screen options={{ headerShown: false }} />
      <AppHeader title={t('Turlar')} onBack={back} />
      <ScrollView style={s.root} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        <Muted>{t('TÜRSAB üyesi seyahat acentelerinin rehberli paket turları.')}</Muted>
        <View style={s.form}>
          <PlaceField label={t('Nereye')} placeholder={t('Yer veya tur adı')} value={draft.to} onChangeText={(v) => set({ to: v })}
            fetchSuggestions={suggest} onSelect={(x) => set({ to: x.value })} />
          <PlaceField label={t('Nereden')} placeholder={t('Tüm şehirler')} value={draft.from} onChangeText={(v) => set({ from: v })}
            fetchSuggestions={suggest} onSelect={(x) => set({ from: x.value })} />
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen((o) => !o)} style={s.fold}
            accessibilityLabel={count > 0 ? t('Filtrele ({count})', { count }) : t('Filtrele')}>
            <Text style={s.foldText}>{count > 0 ? t('Filtrele ({count})', { count }) : t('Filtrele')}</Text>
          </Pressable>
          {open ? (
            <View style={s.panel}>
              <Muted>{t('Bu tarihler arasında başlayıp biten turlar gösterilir.')}</Muted>
              <OptionalDateField label={t('İlk tarih')} value={toDate(draft.dateFrom)} start={toDate(draft.dateFrom) ?? new Date()}
                onChange={(d) => { const v = isoDate(d); set({ dateFrom: v, dateTo: draft.dateTo && draft.dateTo < v ? '' : draft.dateTo }); }} />
              <OptionalDateField label={t('Son tarih')} value={toDate(draft.dateTo)} start={toDate(draft.dateTo) ?? toDate(draft.dateFrom) ?? new Date()}
                onChange={(d) => set({ dateTo: isoDate(d) })} />
              <Chips label={t('Ay seçin')} value={month} options={months.map((m) => ({ value: m.dateFrom, label: t(m.label) }))}
                onChange={(v) => { const m = months.find((x) => x.dateFrom === v); if (m) set(month === v ? { dateFrom: '', dateTo: '' } : { dateFrom: m.dateFrom, dateTo: m.dateTo }); }} />
              <Chips label={t('Kaç gün')} value={draft.days} options={DAYS_OPTIONS.map((o) => ({ value: o.value, label: t(o.label) }))} onChange={(v) => set({ days: v })} />
              <View style={{ gap: space.xs }}>
                <Text style={s.label}>{t('Kişi başı en çok (TL, kalkış şehrine yol hariç)')}</Text>
                <TextInput value={draft.maxPrice} onChangeText={(v) => set({ maxPrice: v.replace(/\D/g, '').slice(0, 7) })} keyboardType="number-pad"
                  placeholder={t('Sınır yok')} accessibilityLabel={t('Kişi başı en çok (TL, kalkış şehrine yol hariç)')} style={s.input} />
              </View>
              <Chips label={t('Sırala')} value={draft.sort} options={SORT_OPTIONS.map((o) => ({ value: o.value, label: t(o.label) }))} onChange={(v) => set({ sort: v })} />
            </View>
          ) : null}
          <Button title={t('Tur ara')} onPress={() => go({ ...draft, page: 0 })} loading={state.loading} busyTitle={t('Aranıyor...')} />
          {count > 0 || applied.sort !== 'date' ? (
            <Pressable accessibilityRole="button" onPress={() => { setDraft(EMPTY_FILTERS); go(EMPTY_FILTERS); }} style={s.clear}>
              <Text style={s.clearText}>{t('Filtreleri temizle')}</Text>
            </Pressable>
          ) : null}
        </View>
        {state.data ? <Text style={s.count} accessibilityLiveRegion="polite">{resultCountText(total, t)}</Text> : null}
        <AsyncView state={state} isEmpty={(d) => d.items.length === 0} emptyText={emptyToursText(applied, t)}>
          {(data) => (
            <View style={{ gap: space.lg }}>
              {data.items.map((tour: TourCard) => {
                const src = tourPhotoSrc(tour.coverUrl);
                const where = t('{city} kalkışlı, {duration}', { city: tour.departureCity, duration: durationLabel(t, tour.days, tour.nights) });
                const minimum = tour.guaranteed ? t('Kesin hareket')
                  : tour.minPeople && tour.minPeople >= 2 && typeof tour.sold === 'number' && tour.sold > 0
                    ? t('En az {min} kişiyle kesinleşir, şu an {count} kişi.', { min: tour.minPeople, count: tour.sold }) : null;
                return (
                  <Tap key={tour.id} onPress={() => router.push(`/tur/${tour.id}` as Href)} accessibilityRole="button"
                    accessibilityLabel={[tour.title, where, formatTry(tour.priceFrom, locale), minimum].filter(Boolean).join(', ')} style={s.card}>
                    <TourCover src={src} style={s.cover} />
                    <View style={s.body}>
                      <Text style={s.title}>{tour.title}</Text>
                      <Muted>{where}</Muted>
                      <Text style={s.price}>{cardPriceText(t, tour, n => formatTry(n, locale))}</Text>
                      {tour.currency === 'TRY' ? <ApproxForeign amount={tour.priceFrom} /> : null}
                      <Muted>{t('Kalkış: {city}. Oraya yolculuk fiyata dahil değil.', { city: tour.departureCity })}</Muted>
                      <Muted>{`${tour.nextDeparture ? t('En yakın kalkış {date}', { date: formatDate(tour.nextDeparture, locale) }) : t('Şu anda satışta kalkış yok')}, ${tour.agencyName}`}</Muted>
                      {minimum ? <Text style={[s.minimum, tour.guaranteed && s.minimumOn]}>{minimum}</Text> : null}
                    </View>
                  </Tap>
                );
              })}
              {pages > 1 ? (
                <View style={s.pager}>
                  <Button kind="secondary" title={t('Önceki')} disabled={applied.page === 0} onPress={() => go({ ...applied, page: applied.page - 1 })} />
                  <Muted>{t('Sayfa {page} / {pages}', { page: applied.page + 1, pages })}</Muted>
                  <Button kind="secondary" title={t('Sonraki')} disabled={applied.page + 1 >= pages} onPress={() => go({ ...applied, page: applied.page + 1 })} />
                </View>
              ) : null}
            </View>
          )}
        </AsyncView>
        {state.data && state.data.items.length === 0 && count > 0 ? (
          <Pressable accessibilityRole="button" onPress={() => { setDraft(EMPTY_FILTERS); go(EMPTY_FILTERS); }} style={s.clear}>
            <Text style={s.clearText}>{t('Filtreleri temizle')}</Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </View>
  );
}

const makeStyles = ({ color, type }: Theme) => StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surface },
  content: { padding: space.xl, gap: space.lg },
  form: { gap: space.md, padding: space.md, borderRadius: 12, borderWidth: 1, borderColor: color.outlineVariant, backgroundColor: color.surfaceContainer },
  fold: { minHeight: MIN_TOUCH, alignSelf: 'flex-start', justifyContent: 'center', paddingHorizontal: space.lg, borderRadius: 999, borderWidth: 1, borderColor: color.outlineVariant, backgroundColor: color.surfaceLowest },
  foldText: { ...type.labelLg, color: color.onSurface },
  panel: { gap: space.md },
  label: { ...type.labelSm, color: color.onSurfaceVariant },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: { minHeight: MIN_TOUCH, justifyContent: 'center', paddingHorizontal: space.lg, borderRadius: 999, borderWidth: 1, borderColor: color.outlineVariant, backgroundColor: color.surfaceLowest },
  chipOn: { borderColor: color.primary, backgroundColor: color.primary },
  chipText: { ...type.labelLg, color: color.onSurface },
  chipTextOn: { color: color.onPrimary },
  input: { ...type.bodyMd, minHeight: MIN_TOUCH, paddingHorizontal: space.md, borderRadius: 8, borderWidth: 1, borderColor: color.outlineVariant, backgroundColor: color.surfaceLowest, color: color.onSurface },
  clear: { minHeight: MIN_TOUCH, justifyContent: 'center', alignSelf: 'center' },
  clearText: { ...type.labelLg, color: color.primary },
  count: { ...type.labelSm, color: color.onSurfaceVariant },
  card: { borderRadius: 12, borderWidth: 1, borderColor: color.outlineVariant, overflow: 'hidden', backgroundColor: color.surfaceLowest },
  cover: { width: '100%', aspectRatio: 4 / 3 },
  body: { padding: space.lg, gap: space.xs },
  title: { ...type.titleMd, color: color.onSurface },
  price: { ...type.bodyMd, color: color.onSurface, fontWeight: '600' },
  minimum: { ...type.labelSm, color: color.onSurfaceVariant },
  minimumOn: { color: color.primary },
  pager: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
});
