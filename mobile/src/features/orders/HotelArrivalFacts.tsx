import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { api } from '@/api';
import { useT } from '@/i18n/LanguageContext';
import { useTheme } from '@/theme/ThemeContext';
import { space } from '@/theme/theme';
import { arrivalLines, type ArrivalFacts } from '@/features/orders/hotelArrival';
import { HOTEL_DESK_TITLE, hotelDeskLines, HOTEL_MINOR_GUEST_TEXT } from '@/features/orders/hotelDesk';

const cache = new Map<string, Promise<ArrivalFacts | null>>();

/** D149: the hotel's arrival facts, read once per hotel (null when the hotel cannot be read). */
export function loadArrivalFacts(hotelId: string): Promise<ArrivalFacts | null> {
  let p = cache.get(hotelId);
  if (!p) {
    p = api.get<ArrivalFacts>(`/api/hotels/${encodeURIComponent(hotelId)}/arrival-facts`).then((r) => r ?? null, () => null);
    cache.set(hotelId, p);
  }
  return p;
}

export function useArrivalFacts(hotelId: string | null | undefined): ArrivalFacts | null | undefined {
  const [facts, setFacts] = useState<{ id: string; f: ArrivalFacts | null } | null>(null);
  useEffect(() => {
    if (!hotelId) return;
    let alive = true;
    void loadArrivalFacts(hotelId).then((f) => { if (alive) setFacts({ id: hotelId, f }); });
    return () => { alive = false; };
  }, [hotelId]);
  return facts && facts.id === hotelId ? facts.f : undefined;
}

/** D149 on the hotel screen and the offer (app twin of the web HotelArrivalFacts). */
export function HotelArrivalFacts({ hotelId }: { hotelId: string | null | undefined }) {
  const { t } = useT();
  const { color, type } = useTheme();
  const facts = useArrivalFacts(hotelId);
  if (facts === undefined || facts === null) return null;
  return (
    <View testID="hotel-arrival-facts" style={{ gap: space.xs }}>
      <Text style={[type.labelLg, { color: color.onSurface }]}>{t('Giriş ve çıkış')}</Text>
      {arrivalLines(facts, t).map((l) => <Text key={l} style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{l}</Text>)}
    </View>
  );
}

/** i7-3 + D149 "At the hotel desk" on a paid hotel voucher (app twin of the web HotelDeskBlock). */
export function HotelDeskBlock({ hotelId, hasShortCode }: { hotelId: string | null | undefined; hasShortCode: boolean }) {
  const { t } = useT();
  const { color, type } = useTheme();
  const facts = useArrivalFacts(hotelId);
  return (
    <View testID="hotel-desk" style={{ gap: space.xs }}>
      <Text style={[type.labelLg, { color: color.onSurface }]}>{t(HOTEL_DESK_TITLE)}</Text>
      {hotelDeskLines(hasShortCode, t, facts ? arrivalLines(facts, t) : null).map((l) => (
        <Text key={l} style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{`• ${l}`}</Text>
      ))}
    </View>
  );
}

/** D149 in "Kısaca" (app twin): the hotel's arrival lines under a hotel item. */
export function ArrivalSummaryLines({ hotelId, style }: { hotelId: string | null | undefined; style?: import('react-native').StyleProp<import('react-native').TextStyle> }) {
  const { t } = useT();
  const facts = useArrivalFacts(hotelId);
  // z8: the minor-guest line shows also when the hotel stated no arrival facts
  const lines = [...(facts ? arrivalLines(facts, t) : []), t(HOTEL_MINOR_GUEST_TEXT)];
  return <>{lines.map((l) => <Text key={l} style={style} testID="order-summary-arrival">{l}</Text>)}</>;
}
