import { useCallback, useEffect, useRef, type ComponentRef } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Pressable } from '@/components/Tap';
import { fareChips, type FareChip, type FareDay } from '@/features/flights/fareStrip';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';

type ScrollViewRef = ComponentRef<typeof ScrollView>;

/** 7-day low-fare strip. Hidden by the caller on error; skeleton chips while `days` is null. */
export function FareStrip({ days, selected, onSelect, emptyText, feePerPax = 0 }: { days: FareDay[] | null; selected: string; onSelect: (date: string) => void; emptyText?: string; /** 7.7: service fee per passenger */ feePerPax?: number }) {
  const s = useStyles(makeStyles);
  const { t, locale } = useT();
  const chips: FareChip[] | null = days ? fareChips(days, selected, emptyText, feePerPax, t, locale) : null;
  const scrollRef = useRef<ScrollViewRef>(null);
  const viewWidth = useRef(0);
  const layouts = useRef<Record<string, { x: number; width: number }>>({});
  const scrolled = useRef(false);
  const hasChips = chips !== null;
  // Centre the selected chip; instant the first time, animated afterwards.
  const centre = useCallback((date: string) => {
    const box = layouts.current[date];
    if (!box || viewWidth.current <= 0) return;
    scrollRef.current?.scrollTo({ x: Math.max(0, box.x - (viewWidth.current - box.width) / 2), animated: scrolled.current });
    scrolled.current = true;
  }, []);
  useEffect(() => { if (hasChips) centre(selected); }, [selected, hasChips, centre]);
  return (
    <ScrollView ref={scrollRef} onLayout={(e) => { viewWidth.current = e.nativeEvent.layout.width; centre(selected); }} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.row} accessibilityLabel={t('Tarihe göre en düşük fiyatlar')}>
      {chips
        ? chips.map((c) => (
          <Pressable key={c.date} accessibilityRole="button" accessibilityLabel={c.label} accessibilityState={{ selected: c.selected }}
            onLayout={(e) => { const { x, width } = e.nativeEvent.layout; layouts.current[c.date] = { x, width }; if (c.selected) centre(c.date); }}
            onPress={() => onSelect(c.date)} style={[s.chip, c.selected && s.chipSelected]}>
            <Text style={[s.day, c.selected && s.textSelected]}>{c.title}</Text>
            <Text style={[s.price, !c.hasPrice && s.none, c.selected && s.textSelected]}>{c.priceText}</Text>
            {c.cheapest ? <Text style={[s.badge, c.selected && s.textSelected]}>{t('En ucuz')}</Text> : null}
          </Pressable>
        ))
        : Array.from({ length: 7 }, (_, i) => <View key={i} style={[s.chip, s.skeleton]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />)}
    </ScrollView>
  );
}

const makeStyles = ({ color, type, radius }: Theme) => StyleSheet.create({
  row: { gap: space.sm, paddingVertical: space.xs },
  chip: { minWidth: 88, minHeight: MIN_TOUCH + 20, paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: radius.md, borderWidth: 1, borderColor: color.outlineVariant, backgroundColor: color.surfaceLowest, alignItems: 'center', justifyContent: 'center' },
  chipSelected: { backgroundColor: color.primary, borderColor: color.primary },
  skeleton: { backgroundColor: color.surfaceContainer, borderColor: color.surfaceContainer },
  day: { ...type.labelSm, color: color.onSurfaceVariant },
  price: { ...type.monoSm, color: color.onSurface },
  none: { color: color.onSurfaceVariant },
  badge: { ...type.labelSm, color: color.primary },
  textSelected: { color: color.onPrimary },
});
