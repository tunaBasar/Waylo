import { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { airlineCodeOf } from '@/features/flights/airlineCode';
import type { FlightOffer } from '@/api';
import { StatusPill } from '@/components/StatusPill';
import { AIRLINE_CANCEL_TEXT } from '@/features/format';
import { baggageText, changeText, isDuffelOffer, minutesText, refundText, stopsText, testBadgeText, totalDurationText } from '@/features/flights/duffel';
import { travelMinutes } from '@/features/travelTime';
import { useT } from '@/i18n/LanguageContext';
import { trT, type TFn } from '@/i18n/i18n';
import { space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles } from '@/theme/ThemeContext';

/** Text under the route line: INTERNAL keeps "duration · Aktarmasız", DUFFEL shows total duration and the stops. */
export function offerMiddleText(o: FlightOffer, t: TFn = trT): string {
  if (!isDuffelOffer(o)) return `${minutesText(travelMinutes(o.departureTime, o.arrivalTime), t)} · ${t('Aktarmasız')}`;
  return [totalDurationText(o, t), stopsText(o.segments, t)].filter(Boolean).join(' · ');
}

/** Airline logo and the test badge of a DUFFEL offer (nothing for INTERNAL offers). */
export function DuffelOfferHead({ o }: { o: FlightOffer }) {
  const s = useStyles(makeStyles);
  const { t } = useT();
  const found = testBadgeText(o);
  const badge = found ? t(found) : null;
  // persona i6: a logo that cannot load leaves no broken picture, the airline code stands there instead
  const [logoFailed, setLogoFailed] = useState(false);
  if (!isDuffelOffer(o) || (!o.airlineLogoUrl && !badge)) return null;
  return (
    <View style={s.head}>
      {o.airlineLogoUrl && !logoFailed ? <Image source={{ uri: o.airlineLogoUrl }} style={s.logo} resizeMode="contain" accessibilityElementsHidden importantForAccessibility="no" onError={() => setLogoFailed(true)} /> : null}
      {o.airlineLogoUrl && logoFailed && airlineCodeOf(o) ? <Text style={s.code}>{airlineCodeOf(o)}</Text> : null}
      {badge ? <StatusPill tone="warning" text={badge} /> : null}
    </View>
  );
}

/** Baggage, refund and change conditions plus the airline rules line of a DUFFEL offer. */
/** `rule` is ignored since 31.12 (kept so old callers compile): a DUFFEL flight shows the airline sentence only. */
export function DuffelOfferRules({ o }: { o: FlightOffer; rule?: string | null }) {
  const s = useStyles(makeStyles);
  const { t, locale } = useT();
  if (!isDuffelOffer(o)) return null;
  const lines = [baggageText(o.baggage, t), refundText(o.refund, t, locale), changeText(o.change, t, locale)].filter((x): x is string => !!x);
  return (
    <View style={s.rules}>
      {lines.map((l) => <Text key={l} style={s.muted}>{l}</Text>)}
      {/* the platform's own rule never applies to a DUFFEL flight (DUFFEL-ADAPTER 3.5): one airline sentence everywhere */}
      <Text style={s.muted}>{t(AIRLINE_CANCEL_TEXT)}</Text>
    </View>
  );
}

const makeStyles = ({ color, type }: Theme) => StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  logo: { width: 24, height: 24 },
  code: { ...type.labelSm, color: color.onSurfaceVariant, fontWeight: '700' },
  rules: { gap: 2 },
  muted: { ...type.bodyMd, color: color.onSurfaceVariant },
});
