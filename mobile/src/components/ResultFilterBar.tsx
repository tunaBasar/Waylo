// Sort and filter bar above the flight and bus result lists (SEARCH-DISCOVERY-CONTRACT.md section 25).
// Stateless: the screen owns the ResultFilters value, so it survives changing the day on the fare strip.
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Pressable } from '@/components/Tap';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import {
  activeFilterCount, cabinLabel, companyChipLabel, DEFAULT_FILTERS, NO_MATCH_TEXT, SLOT_OPTIONS, SORT_OPTIONS, sortLabel,
  summaryText, toggle, type ResultFilters, type ResultKind,
} from '@/features/results/filters';
import {
  activeCarFilterCount, CAR_SORT_OPTIONS, carSortLabel, categoryLabel, DEFAULT_CAR_FILTERS, fuelLabel, transmissionLabel, type CarFilters,
} from '@/features/cars/filters';
import {
  activeHotelFilterCount, DEFAULT_HOTEL_FILTERS, HOTEL_SORT_OPTIONS, hotelSortLabel, starChipLabel, type HotelFilters,
} from '@/features/hotels/filters';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';

type Props = {
  value: ResultFilters;
  onChange: (f: ResultFilters) => void;
  companies: { name: string; count: number }[];
  cabins: string[];
};

function Chip({ label, text, mono, on, onPress, radio }: { label: string; text: string; mono?: string; on: boolean; onPress: () => void; radio?: boolean }) {
  const s = useStyles(makeStyles);
  const { color } = useTheme();
  const fg = on ? color.onPrimary : color.onSurface;
  return (
    <Pressable accessibilityRole={radio ? 'radio' : 'togglebutton'} accessibilityLabel={label}
      accessibilityState={radio ? { selected: on } : { checked: on }} onPress={onPress} style={[s.chip, on && s.chipOn]}>
      {on ? <MaterialCommunityIcons name="check" size={16} color={fg} accessibilityElementsHidden importantForAccessibility="no" /> : null}
      <Text textBreakStrategy="simple" numberOfLines={1} style={[s.chipText, { color: fg }]}>{text}</Text>
      {mono ? <Text style={[s.chipMono, { color: fg }]}>{mono}</Text> : null}
    </Pressable>
  );
}

export function ResultFilterBar({ value, onChange, companies, cabins }: Props) {
  const s = useStyles(makeStyles);
  const { color } = useTheme();
  const { t } = useT();
  const [panel, setPanel] = useState<'none' | 'sort' | 'filter'>('none');
  const active = activeFilterCount(value);
  const flip = (p: 'sort' | 'filter') => setPanel(panel === p ? 'none' : p);
  return (
    <View style={s.bar} accessibilityRole="toolbar" accessibilityLabel={t('Sıralama ve filtreler')}>
      <View style={s.row}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Sırala: {sort}', { sort: sortLabel(value.sort, t) })} accessibilityState={{ expanded: panel === 'sort' }} aria-expanded={panel === 'sort'}
          onPress={() => flip('sort')} style={[s.ctl, panel === 'sort' && s.ctlOpen]}>
          <MaterialCommunityIcons name="sort" size={18} color={color.onSurface} accessibilityElementsHidden importantForAccessibility="no" />
          <Text style={s.ctlText} numberOfLines={1}>{sortLabel(value.sort, t)}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={active > 0 ? t('Filtrele, {active} filtre seçili', { active }) : t('Filtrele')} accessibilityState={{ expanded: panel === 'filter' }} aria-expanded={panel === 'filter'}
          onPress={() => flip('filter')} style={[s.ctl, panel === 'filter' && s.ctlOpen]}>
          <MaterialCommunityIcons name="filter-variant" size={18} color={color.onSurface} accessibilityElementsHidden importantForAccessibility="no" />
          <Text style={s.ctlText}>{t('Filtrele')}</Text>
          {active > 0 ? <View style={s.badge}><Text style={s.badgeText}>{active}</Text></View> : null}
        </Pressable>
      </View>
      {/* y1 (Kerem): the departure hours of the filter panel, findable without opening it */}
      <View style={s.wrap} accessibilityLabel={t('Kalkış saati')}>
        {SLOT_OPTIONS.filter((o) => o.key !== 'night').map((o) => (
          <Chip key={o.key} label={`${t(o.name)} ${o.range}`} text={t(o.name)} on={value.slots.includes(o.key)}
            onPress={() => onChange({ ...value, slots: toggle(value.slots, o.key) })} />
        ))}
      </View>
      {panel === 'sort' ? (
        <View style={s.wrap} accessibilityRole="radiogroup" accessibilityLabel={t('Sırala')}>
          {SORT_OPTIONS.map((o) => (
            <Chip key={o.key} radio label={t(o.label)} text={t(o.label)} on={value.sort === o.key}
              onPress={() => { onChange({ ...value, sort: o.key }); setPanel('none'); }} />
          ))}
        </View>
      ) : null}
      {panel === 'filter' ? (
        <View style={s.panel}>
          {companies.length > 0 ? (
            <View style={s.group} accessibilityLabel={t('Firma')}>
              <Text style={s.groupTitle}>{t('Firma')}</Text>
              <View style={s.wrap}>
                {companies.map((c) => (
                  <Chip key={c.name} label={companyChipLabel(c.name, c.count)} text={c.name} mono={`(${c.count})`}
                    on={value.companies.includes(c.name)} onPress={() => onChange({ ...value, companies: toggle(value.companies, c.name) })} />
                ))}
              </View>
            </View>
          ) : null}
          <View style={s.group} accessibilityLabel={t('Kalkış saati')}>
            <Text style={s.groupTitle}>{t('Kalkış saati')}</Text>
            <View style={s.wrap}>
              {SLOT_OPTIONS.map((o) => (
                <Chip key={o.key} label={`${t(o.name)} ${o.range}`} text={t(o.name)} mono={o.range}
                  on={value.slots.includes(o.key)} onPress={() => onChange({ ...value, slots: toggle(value.slots, o.key) })} />
              ))}
            </View>
          </View>
          {cabins.length > 0 ? (
            <View style={s.group} accessibilityLabel={t('Kabin')}>
              <Text style={s.groupTitle}>{t('Kabin')}</Text>
              <View style={s.wrap}>
                {cabins.map((c) => (
                  <Chip key={c} label={cabinLabel(c, t)} text={cabinLabel(c, t)} on={value.cabin === c}
                    onPress={() => onChange({ ...value, cabin: value.cabin === c ? null : c })} />
                ))}
              </View>
            </View>
          ) : null}
          {active > 0 ? (
            <Pressable accessibilityRole="button" accessibilityLabel={t('Filtreleri temizle')} onPress={() => onChange({ ...DEFAULT_FILTERS, sort: value.sort })} style={s.clear}>
              <Text style={s.clearText}>{t('Filtreleri temizle')}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

type CarBarProps = {
  value: CarFilters;
  onChange: (f: CarFilters) => void;
  companies: { name: string; count: number }[];
  transmissions: string[];
  fuels: string[];
  categories: string[];
};

/** The car variant of the bar (section 26): same look, car sort and filters. Groups with no options are hidden. */
export function CarFilterBar({ value, onChange, companies, transmissions, fuels, categories }: CarBarProps) {
  const s = useStyles(makeStyles);
  const { color } = useTheme();
  const { t } = useT();
  const [panel, setPanel] = useState<'none' | 'sort' | 'filter'>('none');
  const active = activeCarFilterCount(value);
  const flip = (p: 'sort' | 'filter') => setPanel(panel === p ? 'none' : p);
  const group = (title: string, options: string[], text: (v: string) => string, picked: string[], key: 'transmissions' | 'fuels' | 'categories') => (
    options.length > 0 ? (
      <View style={s.group} accessibilityLabel={title}>
        <Text style={s.groupTitle}>{title}</Text>
        <View style={s.wrap}>
          {options.map((o) => (
            <Chip key={o} label={text(o)} text={text(o)} on={picked.includes(o)} onPress={() => onChange({ ...value, [key]: toggle(picked, o) })} />
          ))}
        </View>
      </View>
    ) : null
  );
  return (
    <View style={s.bar} accessibilityRole="toolbar" accessibilityLabel={t('Sıralama ve filtreler')}>
      <View style={s.row}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Sırala: {sort}', { sort: t(carSortLabel(value.sort)) })} accessibilityState={{ expanded: panel === 'sort' }} aria-expanded={panel === 'sort'}
          onPress={() => flip('sort')} style={[s.ctl, panel === 'sort' && s.ctlOpen]}>
          <MaterialCommunityIcons name="sort" size={18} color={color.onSurface} accessibilityElementsHidden importantForAccessibility="no" />
          <Text style={s.ctlText} numberOfLines={1}>{t(carSortLabel(value.sort))}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={active > 0 ? t('Filtrele, {active} filtre seçili', { active }) : t('Filtrele')} accessibilityState={{ expanded: panel === 'filter' }} aria-expanded={panel === 'filter'}
          onPress={() => flip('filter')} style={[s.ctl, panel === 'filter' && s.ctlOpen]}>
          <MaterialCommunityIcons name="filter-variant" size={18} color={color.onSurface} accessibilityElementsHidden importantForAccessibility="no" />
          <Text style={s.ctlText}>{t('Filtrele')}</Text>
          {active > 0 ? <View style={s.badge}><Text style={s.badgeText}>{active}</Text></View> : null}
        </Pressable>
      </View>
      {panel === 'sort' ? (
        <View style={s.wrap} accessibilityRole="radiogroup" accessibilityLabel={t('Sırala')}>
          {CAR_SORT_OPTIONS.map((o) => (
            <Chip key={o.key} radio label={t(o.label)} text={t(o.label)} on={value.sort === o.key}
              onPress={() => { onChange({ ...value, sort: o.key }); setPanel('none'); }} />
          ))}
        </View>
      ) : null}
      {panel === 'filter' ? (
        <View style={s.panel}>
          {companies.length > 0 ? (
            <View style={s.group} accessibilityLabel={t('Firma')}>
              <Text style={s.groupTitle}>{t('Firma')}</Text>
              <View style={s.wrap}>
                {companies.map((c) => (
                  <Chip key={c.name} label={companyChipLabel(c.name, c.count)} text={c.name} mono={`(${c.count})`}
                    on={value.companies.includes(c.name)} onPress={() => onChange({ ...value, companies: toggle(value.companies, c.name) })} />
                ))}
              </View>
            </View>
          ) : null}
          {group(t('Vites'), transmissions, (v) => t(transmissionLabel(v)), value.transmissions, 'transmissions')}
          {group(t('Yakıt'), fuels, (v) => t(fuelLabel(v)), value.fuels, 'fuels')}
          {group(t('Sınıf'), categories, (v) => t(categoryLabel(v)), value.categories, 'categories')}
          {active > 0 ? (
            <Pressable accessibilityRole="button" accessibilityLabel={t('Filtreleri temizle')} onPress={() => onChange({ ...DEFAULT_CAR_FILTERS, sort: value.sort })} style={s.clear}>
              <Text style={s.clearText}>{t('Filtreleri temizle')}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

type HotelBarProps = {
  value: HotelFilters;
  onChange: (f: HotelFilters) => void;
  counts: { stars: { star: number; count: number }[]; score4: number; freeCancel: number; breakfast: number };
};

/** The hotel variant of the bar (section 28): same look, hotel sort and filters. A chip is shown only when a hotel matches it. */
export function HotelFilterBar({ value, onChange, counts }: HotelBarProps) {
  const s = useStyles(makeStyles);
  const { color } = useTheme();
  const { t } = useT();
  const [panel, setPanel] = useState<'none' | 'sort' | 'filter'>('none');
  const active = activeHotelFilterCount(value);
  const flip = (p: 'sort' | 'filter') => setPanel(panel === p ? 'none' : p);
  const extras = [
    { key: 'score4' as const, text: t('Puanı 4 ve üzeri'), count: counts.score4 },
    { key: 'freeCancel' as const, text: t('Ücretsiz iptal'), count: counts.freeCancel },
    { key: 'breakfast' as const, text: t('Kahvaltı dahil'), count: counts.breakfast },
  ].filter((o) => o.count > 0);
  return (
    <View style={s.bar} accessibilityRole="toolbar" accessibilityLabel={t('Otelleri sırala ve filtrele')}>
      <View style={s.row}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Sırala: {sort}', { sort: t(hotelSortLabel(value.sort)) })} accessibilityState={{ expanded: panel === 'sort' }} aria-expanded={panel === 'sort'}
          onPress={() => flip('sort')} style={[s.ctl, panel === 'sort' && s.ctlOpen]}>
          <MaterialCommunityIcons name="sort" size={18} color={color.onSurface} accessibilityElementsHidden importantForAccessibility="no" />
          <Text style={s.ctlText} numberOfLines={1}>{t(hotelSortLabel(value.sort))}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={active > 0 ? t('Filtrele, {active} filtre seçili', { active }) : t('Filtrele')} accessibilityState={{ expanded: panel === 'filter' }} aria-expanded={panel === 'filter'}
          onPress={() => flip('filter')} style={[s.ctl, panel === 'filter' && s.ctlOpen]}>
          <MaterialCommunityIcons name="filter-variant" size={18} color={color.onSurface} accessibilityElementsHidden importantForAccessibility="no" />
          <Text style={s.ctlText}>{t('Filtrele')}</Text>
          {active > 0 ? <View style={s.badge}><Text style={s.badgeText}>{active}</Text></View> : null}
        </Pressable>
      </View>
      {panel === 'sort' ? (
        <View style={s.wrap} accessibilityRole="radiogroup" accessibilityLabel={t('Sırala')}>
          {HOTEL_SORT_OPTIONS.map((o) => (
            <Chip key={o.key} radio label={t(o.label)} text={t(o.label)} on={value.sort === o.key}
              onPress={() => { onChange({ ...value, sort: o.key }); setPanel('none'); }} />
          ))}
        </View>
      ) : null}
      {panel === 'filter' ? (
        <View style={s.panel}>
          {counts.stars.length > 0 ? (
            <View style={s.group} accessibilityLabel={t('Yıldız')}>
              <Text style={s.groupTitle}>{t('Yıldız')}</Text>
              <View style={s.wrap}>
                {counts.stars.map((o) => (
                  <Chip key={o.star} label={t('{star} yıldız ({count})', { star: o.star, count: o.count })} text={t('{count} yıldız', { count: o.star })} mono={`(${o.count})`}
                    on={value.stars.includes(o.star)} onPress={() => onChange({ ...value, stars: toggle(value.stars, o.star) })} />
                ))}
              </View>
            </View>
          ) : null}
          {extras.length > 0 ? (
            <View style={s.group} accessibilityLabel={t('Seçenekler')}>
              <Text style={s.groupTitle}>{t('Seçenekler')}</Text>
              <View style={s.wrap}>
                {extras.map((o) => (
                  <Chip key={o.key} label={`${o.text} (${o.count})`} text={o.text} mono={`(${o.count})`}
                    on={value[o.key]} onPress={() => onChange({ ...value, [o.key]: !value[o.key] })} />
                ))}
              </View>
            </View>
          ) : null}
          {active > 0 ? (
            <Pressable accessibilityRole="button" accessibilityLabel={t('Filtreleri temizle')} onPress={() => onChange({ ...DEFAULT_HOTEL_FILTERS, sort: value.sort })} style={s.clear}>
              <Text style={s.clearText}>{t('Filtreleri temizle')}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/** "7 uçuştan 3 tanesi gösteriliyor", or "Bu filtrelerle sonuç yok." with a clear button. Hidden when there are no results at all. */
export function ResultSummary({ kind, total, shown, onClear }: { kind: ResultKind; total: number; shown: number; onClear: () => void }) {
  const s = useStyles(makeStyles);
  const { t } = useT();
  if (total === 0) return null;
  const text = summaryText(kind, total, shown, t);
  if (summaryText(kind, total, shown) === NO_MATCH_TEXT) {
    return (
      <View style={s.empty}>
        <Text style={s.summary} accessibilityRole="alert">{text}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Filtreleri temizle')} onPress={onClear} style={s.clear}>
          <Text style={s.clearText}>{t('Filtreleri temizle')}</Text>
        </Pressable>
      </View>
    );
  }
  return <Text style={s.summaryMono} accessibilityLiveRegion="polite">{text}</Text>;
}

const makeStyles = ({ color, type, radius }: Theme) => StyleSheet.create({
  bar: { gap: space.sm },
  row: { flexDirection: 'row', gap: space.sm },
  ctl: { flex: 1, minHeight: MIN_TOUCH, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xs, paddingHorizontal: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: color.outlineVariant, backgroundColor: color.surfaceContainer },
  ctlOpen: { borderColor: color.primary },
  ctlText: { ...type.labelLg, color: color.onSurface, flexShrink: 1 },
  badge: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: space.xs, alignItems: 'center', justifyContent: 'center', backgroundColor: color.primary },
  badgeText: { ...type.monoSm, color: color.onPrimary },
  panel: { gap: space.md, padding: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: color.outlineVariant, backgroundColor: color.surfaceLowest },
  group: { gap: space.xs },
  groupTitle: { ...type.labelSm, color: color.onSurfaceVariant },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: { flexShrink: 0, minHeight: MIN_TOUCH, flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingHorizontal: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: color.outlineVariant, backgroundColor: color.surfaceContainer },
  chipOn: { backgroundColor: color.primary, borderColor: color.primary },
  chipText: { ...type.labelLg },
  chipMono: { ...type.monoSm },
  clear: { minHeight: MIN_TOUCH, alignSelf: 'flex-start', justifyContent: 'center', paddingHorizontal: space.sm },
  clearText: { ...type.labelLg, color: color.primary },
  empty: { gap: space.xs, padding: space.md, borderRadius: radius.md, backgroundColor: color.surfaceContainer },
  summary: { ...type.bodyMd, color: color.onSurface },
  summaryMono: { ...type.monoSm, color: color.onSurfaceVariant },
});
