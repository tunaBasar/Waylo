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
import { ApproxForeign } from '@/i18n/ForeignPrice';

const fmt = (amount: number, currency: string, locale: string) => (locale === 'tr-TR' ? money(amount, currency)
  : new Intl.NumberFormat(locale, { style: 'currency', currency, currencyDisplay: 'narrowSymbol' }).format(amount));

/** One room type, one card: the name once, then one row per rate plan with its own "Seç" button. */
export function RoomGroupCard({ group, checkIn, busy, onPick, rooms = 1 }: { rooms?: number; group: AvailableOffer[]; checkIn: string | undefined; busy: string | null; onPick: (o: AvailableOffer, key: string) => void }) {
  const s = useStyles(makeStyles);
  const { color, type } = useTheme();
  const { t, locale } = useT();
  return (
    <View style={s.card}>
      <Text {...subHeading} style={[type.titleMd, { color: color.onSurface }]}>{t(group[0].roomTypeName)}</Text>
      {capacityText(group[0], t) ? <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{capacityText(group[0], t)}</Text> : null}
      {roomSplitText(group[0].roomGuests, t) ? <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{roomSplitText(group[0].roomGuests, t)}</Text> : null}
      {group.map((o) => {
        const key = `${o.roomTypeId}:${o.ratePlanId}`;
        const { free, text } = roomCancelLine(o, checkIn, undefined, t);
        const n = nightlyAmount(o);
        const nightly = n != null ? fmt(n, o.currency, locale) : null;
        return (
          <View key={key} style={s.row}>
            <View style={{ flex: 1, gap: space.xs }}>
              <Text style={[type.labelLg, { color: color.onSurface }]}>{roomMealText(o.mealPlan, t)}</Text>
              <View style={s.policy}>
                {free ? <MaterialCommunityIcons name="check-circle" size={16} color={color.success} accessibilityElementsHidden importantForAccessibility="no" /> : null}
                <Text style={[type.bodyMd, { color: free ? color.success : color.onSurfaceVariant, flex: 1 }]}>{text}</Text>
              </View>
              <Text style={[type.monoMd, { color: color.onSurface }]}>{t('{price} toplam', { price: fmt(o.totalAmount, o.currency, locale) })}</Text>
              {o.currency === 'TRY' ? <ApproxForeign amount={o.totalAmount} /> : null}
              {nightly ? <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{rooms >= 2 ? t('{count} oda, gecelik {price}', { count: rooms, price: nightly }) : t('{price} / gece', { price: nightly })}</Text> : null}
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
