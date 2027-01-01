/**
 * "Olanaklar" and "Erişilebilirlik" on the hotel detail screen (DECISIONS-3112-CONTRACT 5.3). Only what the hotel
 * entered is shown; without accessibility data the block says so and links to the support topic, never guesses.
 */
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter, type Href } from 'expo-router';
import { subHeading } from '@/components/a11y';
import { Tap } from '@/components/Tap';
import { api } from '@/api';
import {
  accessibilityBlock, accessibilityDeclaration, amenityBlock,
  type HotelAmenitiesData,
} from '@/features/hotels/amenities';
import { useT } from '@/i18n/LanguageContext';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';

function Items({ items }: { items: string[] }) {
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  return (
    <View style={s.items}>
      {items.map((x) => (
        <View key={x} style={s.item}>
          <MaterialCommunityIcons name="check" size={16} color={color.primary} accessibilityElementsHidden importantForAccessibility="no" />
          <Text style={[type.bodyMd, { color: color.onSurface }]}>{x}</Text>
        </View>
      ))}
    </View>
  );
}

/** GET /api/hotels/{id}/amenities; null while loading or after an error (then nothing is claimed). */
export function useHotelAmenities(hotelId: string | null | undefined): HotelAmenitiesData | null {
  const [data, setData] = useState<{ id: string; d: HotelAmenitiesData } | null>(null);
  useEffect(() => {
    if (!hotelId) return;
    let off = false;
    api.get<HotelAmenitiesData>(`/api/hotels/${encodeURIComponent(hotelId)}/amenities`)
      .then((d) => { if (!off) setData({ id: hotelId, d }); })
      .catch(() => { /* a failed request shows nothing rather than "not entered" */ });
    return () => { off = true; };
  }, [hotelId]);
  return data && data.id === hotelId ? data.d : null;
}

export function HotelAmenities({ data: d }: { data: HotelAmenitiesData | null }) {
  const { color, type } = useTheme();
  const s = useStyles(makeStyles);
  const router = useRouter();
  const { t } = useT();

  if (!d) return null;
  const data = { d };
  const amenities = amenityBlock(data.d, t);
  const access = accessibilityBlock(data.d, t);
  const muted = [type.bodyMd, { color: color.onSurfaceVariant }];

  return (
    <View style={s.wrap}>
      <View style={s.card} testID="hotel-amenities">
        <Text {...subHeading} style={[type.headlineMd, { color: color.onSurface }]}>{t('Olanaklar')}</Text>
        {amenities.groups.length === 0 && amenities.rooms.length === 0 ? <Text style={muted}>{t('Bu otel olanak bilgisi girmedi.')}</Text> : null}
        {[...amenities.groups.map((g) => ({ title: g.label, items: g.items })), ...amenities.rooms.map((r) => ({ title: r.name, items: r.items }))].map((g) => (
          <View key={g.title} style={s.group}>
            <Text style={[type.titleMd, { color: color.onSurface }]}>{g.title}</Text>
            <Items items={g.items} />
          </View>
        ))}
      </View>
      <View style={s.card} testID="hotel-accessibility">
        <Text {...subHeading} style={[type.headlineMd, { color: color.onSurface }]}>{t('Erişilebilirlik')}</Text>
        {access ? (
          <>
            {access.lines.length > 0 ? <Items items={access.lines} /> : null}
            {access.rooms.map((r) => (
              <View key={r.name} style={s.group}>
                <Text style={[type.titleMd, { color: color.onSurface }]}>{r.name}</Text>
                <Items items={r.items} />
              </View>
            ))}
            {access.missing ? (
              <>
                <Text style={muted} testID="accessibility-open">{access.missing}</Text>
                <Tap accessibilityRole="link" onPress={() => router.push('/support/new?topic=ACCESSIBILITY' as Href)} style={s.link}>
                  <Text style={[type.titleMd, { color: color.primary }]}>{t('Erişilebilirlik hakkında yardım')}</Text>
                </Tap>
              </>
            ) : null}
            <Text style={muted} testID="accessibility-declaration">{accessibilityDeclaration(data.d, t)}</Text>
            <Tap accessibilityRole="link" onPress={() => router.push('/support/new?topic=ACCESSIBILITY' as Href)} style={s.link}>
              <Text style={[type.titleMd, { color: color.primary }]}>{t('Bize yazın')}</Text>
            </Tap>
          </>
        ) : (
          <>
            <Text style={muted} testID="accessibility-missing">{t('Bu otel erişilebilirlik bilgisi girmedi.')}</Text>
            <Tap accessibilityRole="link" onPress={() => router.push('/support/new?topic=ACCESSIBILITY' as Href)} style={s.link}>
              <Text style={[type.titleMd, { color: color.primary }]}>{t('Erişilebilirlik hakkında yardım')}</Text>
            </Tap>
          </>
        )}
      </View>
    </View>
  );
}

const makeStyles = ({ radius, card }: Theme) => StyleSheet.create({
  wrap: { gap: space.md },
  card: {
    backgroundColor: card.backgroundColor, borderWidth: card.borderWidth, borderColor: card.borderColor, borderRadius: radius.lg,
    padding: space.lg, gap: space.sm,
  },
  group: { gap: space.xs },
  items: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  item: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  link: { minHeight: MIN_TOUCH, justifyContent: 'center', alignSelf: 'flex-start' },
});
