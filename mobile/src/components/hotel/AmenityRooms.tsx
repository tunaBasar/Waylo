/**
 * The amenities chosen on the results, carried into the hotel screen (DECISIONS-3112-CONTRACT 5.4), twin of the web
 * AmenityRooms: a hint with the choice and "Olanak filtresini kaldır" on top, room types with every chosen room
 * amenity first with that label, the others under their own heading and still bookable. The label comes from each
 * offer's own room type.
 */
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { subHeading } from '@/components/a11y';
import { Tap } from '@/components/Tap';
import {
  accessibleRoomFacts, amenityHintText, roomCodesOf, splitRoomsByAmenities, type HotelAmenitiesData,
} from '@/features/hotels/amenities';
import { useT } from '@/i18n/LanguageContext';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';

/** The choice and the button that removes it, on top of the rooms. Nothing without a choice. */
export function AmenityHint({ amenities, onClear }: { amenities: string[]; onClear: () => void }) {
  const { t } = useT();
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  if (amenities.length === 0) return null;
  return (
    <View style={s.hint} testID="amenity-hint">
      <Text style={[type.bodyMd, { color: color.onSurface }]}>{amenityHintText(amenities, t)}</Text>
      <Tap accessibilityRole="button" onPress={onClear} style={s.clear} testID="amenity-hint-clear">
        <Text style={[type.titleMd, { color: color.primary }]}>{t('Olanak filtresini kaldır')}</Text>
      </Tap>
    </View>
  );
}

export function AmenityRooms<T>({ groups, amenities, data, roomTypeIdOf, render }: {
  groups: T[];
  amenities: string[];
  data: HotelAmenitiesData | null;
  roomTypeIdOf: (g: T) => string;
  render: (g: T) => ReactNode;
}) {
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const { t } = useT();
  // 1c (persona y2): a room type the hotel marked as "Engelli odası" says so on its row, with its facts, filter or not
  const codes = data ? roomCodesOf(data) : {};
  const withFacts = (g: T): ReactNode => {
    const facts = accessibleRoomFacts(codes[roomTypeIdOf(g)], t);
    if (!facts) return render(g);
    return (
      <View key={roomTypeIdOf(g)} style={s.matching} testID="accessible-room">
        <View style={[s.label, { backgroundColor: color.secondaryContainer }]}>
          <MaterialCommunityIcons name="wheelchair-accessibility" size={14} color={color.onSecondaryContainer} accessibilityElementsHidden importantForAccessibility="no" />
          <Text style={[type.labelSm, { color: color.onSecondaryContainer }]}>{facts.join(' · ')}</Text>
        </View>
        {render(g)}
      </View>
    );
  };
  // Until the room types' amenities are known nothing is split (no room is called matching by guess).
  if (amenities.length === 0 || !data) return <>{groups.map(withFacts)}</>;
  const split = splitRoomsByAmenities(groups, amenities, roomCodesOf(data), roomTypeIdOf, t);
  return (
    <>
      {split.roomLevel.length > 0 && split.matching.length === 0 && split.others.length > 0 ? (
        <Text accessibilityLiveRegion="polite" style={[type.bodyMd, s.warn, { color: color.onSurface }]} testID="amenity-no-matching-room">
          {t('Bu tarihlerde seçtiğiniz olanakları sunan boş oda yok. Diğer odalar aşağıda.')}
        </Text>
      ) : null}
      {split.matching.map((g) => (
        <View key={roomTypeIdOf(g)} style={s.matching} testID="amenity-matching-room">
          {split.label ? (
            <View style={[s.label, { backgroundColor: color.primary }]}>
              <MaterialCommunityIcons name="check" size={14} color={color.onPrimary} accessibilityElementsHidden importantForAccessibility="no" />
              <Text style={[type.labelSm, { color: color.onPrimary }]}>{split.label}</Text>
            </View>
          ) : null}
          {render(g)}
        </View>
      ))}
      {split.roomLevel.length > 0 && split.others.length > 0 ? (
        <>
          <Text {...subHeading} style={[type.titleMd, { color: color.onSurface }]}>{t('Seçtiğiniz olanakları sunmayan odalar')}</Text>
          {split.others.map(withFacts)}
        </>
      ) : null}
    </>
  );
}

const makeStyles = ({ color, radius }: Theme) => StyleSheet.create({
  hint: { borderWidth: 1, borderColor: color.primary, borderRadius: radius.lg, padding: space.md, gap: space.xs, backgroundColor: color.surfaceLowest },
  clear: { minHeight: MIN_TOUCH, justifyContent: 'center', alignSelf: 'flex-start' },
  warn: { padding: space.md, borderRadius: radius.md, backgroundColor: color.surfaceLowest, borderWidth: 1, borderColor: color.outlineVariant },
  matching: { gap: space.xs },
  label: { flexDirection: 'row', alignItems: 'center', gap: space.xs, alignSelf: 'flex-start', paddingHorizontal: space.md, paddingVertical: 2, borderRadius: 999 },
});
