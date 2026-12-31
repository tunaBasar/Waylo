import { StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable } from '@/components/Tap';
import { bagOptionText, bagQuantity, bagsOfPassenger, passengerTitle, setBagQuantity, type ChosenBag, type OfferBag } from '@/features/flights/extras';
import { segmentTabText } from '@/features/flights/seatMap';
import { useT } from '@/i18n/LanguageContext';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';

type SegmentRef = { departureAirport: string; arrivalAirport: string; flightNumber: string };

/**
 * "Ek bagaj" (DUFFEL-PASSENGERS-BAGS-CONTRACT 4): per passenger and option a stepper 0..maxQuantity with
 * "23 kg valiz · ₺1.250" and the segments it covers. Not rendered without bag services.
 */
export function BagsSection({ bags, passengers, segments, chosen, onChange, notice }: {
  bags: OfferBag[]; passengers: number; segments: SegmentRef[] | null | undefined; chosen: ChosenBag[];
  onChange: (next: ChosenBag[]) => void; notice?: string | null;
}) {
  const s = useStyles(makeStyles);
  const { color } = useTheme();
  const { t, locale } = useT();
  if (bags.length === 0) return null;
  const segs = segments ?? [];
  const covers = (b: OfferBag): string =>
    b.segmentIndexes.map((i) => segs[i]).filter((g): g is SegmentRef => !!g).map((g) => segmentTabText(g, t)).join(', ');
  const people = Array.from({ length: Math.max(1, passengers) }, (_, i) => i).filter((i) => bagsOfPassenger(bags, i).length > 0);
  return (
    <View style={s.root}>
      <Text accessibilityRole="header" style={s.title}>{t('Ek bagaj')}</Text>
      {notice ? <Text style={s.notice} accessibilityLiveRegion="polite">{notice}</Text> : null}
      {people.map((p) => (
        <View key={p} style={s.group}>
          {passengers > 1 ? <Text style={s.who}>{passengerTitle(p, t)}</Text> : null}
          {bagsOfPassenger(bags, p).map((b) => {
            const q = bagQuantity(chosen, b.id);
            const atMin = q <= 0;
            const atMax = q >= b.maxQuantity;
            const label = bagOptionText(b, t, locale);
            const where = covers(b);
            const a11y = `${passengers > 1 ? `${passengerTitle(p, t)}, ` : ''}${label}`;
            return (
              <View key={b.id} style={s.row}>
                <View style={s.text}>
                  <Text style={s.option}>{label}</Text>
                  {where ? <Text style={s.hint}>{where}</Text> : null}
                </View>
                <View style={s.stepper}>
                  <Pressable accessibilityRole="button" accessibilityLabel={t('{label}, adedi azaltın', { label: a11y })} accessibilityState={{ disabled: atMin }} disabled={atMin}
                    onPress={() => onChange(setBagQuantity(chosen, b, q - 1))} style={[s.btn, atMin && s.btnOff]}>
                    <MaterialCommunityIcons name="minus" size={20} color={color.primary} accessibilityElementsHidden importantForAccessibility="no" />
                  </Pressable>
                  <Text accessibilityLabel={t('{label}: {count} adet', { label: a11y, count: q })} accessibilityLiveRegion="polite" style={s.count}>{String(q)}</Text>
                  <Pressable accessibilityRole="button" accessibilityLabel={t('{label}, adedi artırın', { label: a11y })} accessibilityState={{ disabled: atMax }} disabled={atMax}
                    onPress={() => onChange(setBagQuantity(chosen, b, q + 1))} style={[s.btn, atMax && s.btnOff]}>
                    <MaterialCommunityIcons name="plus" size={20} color={color.primary} accessibilityElementsHidden importantForAccessibility="no" />
                  </Pressable>
                </View>
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const makeStyles = ({ color, type, radius }: Theme) => StyleSheet.create({
  root: { gap: space.md },
  title: { ...type.titleMd, color: color.onSurface },
  notice: { ...type.bodyMd, color: color.onErrorContainer, backgroundColor: color.errorContainer, padding: space.sm, borderRadius: radius.sm },
  group: { gap: space.sm },
  who: { ...type.labelLg, color: color.onSurface },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  text: { flex: 1, gap: 2 },
  option: { ...type.bodyMd, color: color.onSurface },
  hint: { ...type.labelSm, color: color.onSurfaceVariant },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  btn: { width: MIN_TOUCH, height: MIN_TOUCH, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: color.surfaceContainer, borderWidth: 1, borderColor: color.outlineVariant },
  btnOff: { opacity: 0.4 },
  count: { ...type.monoMd, color: color.onSurface, minWidth: 28, textAlign: 'center' },
});
