import { StyleSheet, Text, View } from 'react-native';
import { subHeading } from '@/components/a11y';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { AvailableOffer } from '@/api';
import { Button } from '@/components/ui';
import { money } from '@/features/format';
import { capacityText, nightlyAmount, roomCancelLine, roomMealText } from '@/features/hotels/rooms';
import { roomSplitText } from '@/features/hotels/roomsParty';
import { space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';

/** One room type, one card: the name once, then one row per rate plan with its own "Seç" button. */
export function RoomGroupCard({ group, checkIn, busy, onPick, rooms = 1 }: { rooms?: number; group: AvailableOffer[]; checkIn: string | undefined; busy: string | null; onPick: (o: AvailableOffer, key: string) => void }) {
  const s = useStyles(makeStyles);
  const { color, type } = useTheme();
  const { t } = useT();
  return (
    <View style={s.card}>
      <Text {...subHeading} style={[type.titleMd, { color: color.onSurface }]}>{group[0].roomTypeName}</Text>
      {capacityText(group[0]) ? <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{capacityText(group[0])}</Text> : null}
      {roomSplitText(group[0].roomGuests) ? <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{roomSplitText(group[0].roomGuests)}</Text> : null}
      {group.map((o) => {
        const key = `${o.roomTypeId}:${o.ratePlanId}`;
        const { free, text } = roomCancelLine(o, checkIn);
        const n = nightlyAmount(o);
        const nightly = n != null ? money(n, o.currency) : null;
        return (
          <View key={key} style={s.row}>
            <View style={{ flex: 1, gap: space.xs }}>
              <Text style={[type.labelLg, { color: color.onSurface }]}>{roomMealText(o.mealPlan)}</Text>
              <View style={s.policy}>
                {free ? <MaterialCommunityIcons name="check-circle" size={16} color={color.success} accessibilityElementsHidden importantForAccessibility="no" /> : null}
                <Text style={[type.bodyMd, { color: free ? color.success : color.onSurfaceVariant, flex: 1 }]}>{text}</Text>
              </View>
              <Text style={[type.monoMd, { color: color.onSurface }]}>{`${money(o.totalAmount, o.currency)} toplam`}</Text>
              {nightly ? <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{rooms >= 2 ? `${rooms} oda, gecelik ${nightly}` : `${nightly} / gece`}</Text> : null}
            </View>
            <Button title={busy === key ? t('Alınıyor...') : t('Seç')} disabled={busy !== null} onPress={() => onPick(o, key)} />
          </View>
        );
      })}
    </View>
  );
}

const makeStyles = ({ color, radius, card }: Theme) => StyleSheet.create({
  card: { backgroundColor: card.backgroundColor, borderWidth: card.borderWidth, borderColor: card.borderColor, borderRadius: radius.lg, padding: space.lg, gap: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingTop: space.md, borderTopWidth: 1, borderTopColor: color.outlineVariant },
  policy: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
});
