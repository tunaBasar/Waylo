import { Text, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { Tap } from '@/components/Tap';
import type { CartItem } from '@/api/types';
import { useT } from '@/i18n/LanguageContext';
import { useTheme } from '@/theme/ThemeContext';
import { MIN_TOUCH, space } from '@/theme/theme';
import { SellerBox } from '@/features/legal/LegalAcceptBox';
import { AGENCY_CANCEL_NOTE, freeCancelLabel, travellerNamesText } from './tours';
import { minimumSnapshotText } from './tourMinimum';

/**
 * Twin of web components/tours/TourCartLines (DECISIONS-3112 8.3, 8.4): under a TOUR item of the cart the travellers, the
 * cancellation line, what the agency's cancellation means, the minimum of the departure, the seller box and a way back to
 * the tour to change date or travellers.
 */
export function TourCartLines({ item }: { item: CartItem }) {
  const { t, locale } = useT();
  const { color, type } = useTheme();
  const router = useRouter();
  const tour = item.tour;
  const names = travellerNamesText((item.request as Record<string, unknown>).travellers);
  const minimum = tour ? minimumSnapshotText(tour.minPeople, t) : null;
  const line = [type.bodyMd, { color: color.onSurfaceVariant }];
  return (
    <View style={{ gap: space.xs }}>
      {names ? <Text style={line}>{names}</Text> : null}
      {tour ? <Text style={line}>{freeCancelLabel(t, tour.freeCancelUntil, tour.freeCancelDays, locale)}</Text> : null}
      <Text style={line}>{t(AGENCY_CANCEL_NOTE)}</Text>
      {minimum ? <Text style={line}>{minimum}</Text> : null}
      {tour ? (
        <Tap accessibilityRole="link" onPress={() => router.push(`/tur/${encodeURIComponent(tour.tourId)}` as Href)}
          style={{ minHeight: MIN_TOUCH, justifyContent: 'center' }}>
          <Text style={[type.labelLg, { color: color.primary, textDecorationLine: 'underline' }]}>{t('Tarihi veya katılımcıları değiştir')}</Text>
        </Tap>
      ) : null}
      <SellerBox vertical="TOUR" provider={item.place ?? null} licence={tour?.tursabNumber ?? null} />
    </View>
  );
}
