import { useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { FlightOffer } from '@/api';
import { Button } from '@/components/ui';
import { money } from '@/features/format';
import { cardDurationText, clockText, optionDetail, optionLabel, shortStopsText } from '@/features/flights/group';
import { arrivalDayOffset } from '@/features/travelTime';
import { withServiceFee, priceNoteText } from '@/features/flights/passengers';
import { space, MIN_TOUCH } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';

/** "₺1.800'den" for a group with more than one option, plain price otherwise; with the service fee per passenger (7.7). */
export const fromPrice = (o: FlightOffer, multi: boolean, feePerPax = 0) =>
  `${money(withServiceFee(o.totalAmount, feePerPax, 1, o.currency), o.currency)}${multi ? "'den" : ''}`;

/** Mixed party (FLIGHT-CHILDREN-CONTRACT 5): the group total ("₺5.400'den" for several options) instead of the per-person price; with every seated passenger's fee (7.7). */
export const groupFromPrice = (o: FlightOffer, multi: boolean, feePerPax = 0) =>
  `${money(typeof o.groupTotal === 'number' ? withServiceFee(o.groupTotal, feePerPax, (o.adults ?? 1) + (o.children ?? 0), o.currency) : withServiceFee(o.totalAmount, feePerPax, 1, o.currency), o.currency)}${multi ? "'den" : ''}`;

/**
 * Card face of one flight (rival layout): airline + number and the price on top, big times with a duration line,
 * airports under the times. Short texts are single line: Android measures them a few pixels short and cut "1 sa 25 dk".
 * `options` (multi-option groups): the hint under the price, "2 seçenek ▾" closed, "Seçenekleri gizle ▴" open.
 * `partyLine` (mixed parties): the group total is shown with this line ("2 yetişkin, 1 çocuk, 1 bebek için") under it.
 */
export function FlightCardBody({ o, multi, footer, options, partyLine, feePerPax = 0 }: { o: FlightOffer; multi: boolean; footer?: ReactNode; options?: { count: number; open: boolean }; partyLine?: string | null; /** 7.7: service fee per passenger, 0 when off */ feePerPax?: number }) {
  const s = useStyles(makeStyles);
  const { type, color } = useTheme();
  const plus = arrivalDayOffset(o.departureTime, o.arrivalTime);
  const muted = [type.labelSm, { color: color.onSurfaceVariant }];
  return (
    <View style={{ gap: space.sm }}>
      <View style={s.top}>
        <View style={{ flex: 1 }}>
          <Text style={muted} numberOfLines={1}>{o.airline}</Text>
          <Text style={[type.titleMd, { color: color.onSurface }]} numberOfLines={1}>{o.flightNumber}</Text>
        </View>
        <View style={{ alignItems: 'flex-end', flexShrink: 1, maxWidth: '60%' }}>
          <Text style={[type.titleMd, s.tab, { color: color.onSurface }]} numberOfLines={1}>{partyLine ? groupFromPrice(o, multi, feePerPax) : fromPrice(o, multi, feePerPax)}</Text>
          <Text style={[muted, { textAlign: 'right' }]} numberOfLines={2}>{priceNoteText(partyLine ?? 'kişi başı', feePerPax, o.currency)}</Text>
          {options && options.count > 1 ? (
            <Text style={[type.labelSm, { color: color.primary }]} numberOfLines={1}>
              {options.open ? 'Seçenekleri gizle ▴' : `${options.count} seçenek ▾`}
            </Text>
          ) : null}
        </View>
      </View>
      <View style={s.times}>
        <View>
          <Text style={[type.headlineMd, s.tab, { color: color.onSurface }]} numberOfLines={1}>{clockText(o.departureTime)}</Text>
          <Text style={muted} numberOfLines={1}>{o.departureAirport}</Text>
        </View>
        <View style={s.mid}>
          <Text style={muted} numberOfLines={1}>{cardDurationText(o)}</Text>
          <View style={[s.line, { backgroundColor: color.outlineVariant }]} />
          <Text style={muted} numberOfLines={1}>{shortStopsText(o)}</Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
            <Text style={[type.headlineMd, s.tab, { color: color.onSurface }]} numberOfLines={1}>{clockText(o.arrivalTime)}</Text>
            {plus > 0 ? <Text style={[type.labelSm, { color: color.warning }]} numberOfLines={1}>{`+${plus}`}</Text> : null}
          </View>
          <Text style={muted} numberOfLines={1}>{o.arrivalAirport}</Text>
        </View>
      </View>
      {footer}
    </View>
  );
}

/**
 * One flight, one card. The root carries the card frame; the face (children, a Pressable without its own frame)
 * sits on top. A single offer behaves like the old card (tap selects). With several offers a tap opens the options
 * inside the card under a hairline: one row per offer, cheapest first, each with a "Seç" button.
 */
export function FlightGroupCard({ group, onSelect, children, feePerPax = 0 }: {
  group: FlightOffer[]; onSelect: (o: FlightOffer) => void;
  children: (p: { head: FlightOffer; multi: boolean; open: boolean; press: () => void }) => ReactNode;
  /** 7.7: service fee per passenger for the option rows, 0 when off */
  feePerPax?: number;
}) {
  const s = useStyles(makeStyles);
  const { type, color } = useTheme();
  const [open, setOpen] = useState(false);
  const multi = group.length > 1;
  const head = group[0];
  const press = () => { if (multi) setOpen((v) => !v); else onSelect(head); };
  return (
    <View style={s.card}>
      {children({ head, multi, open, press })}
      {multi && open ? group.map((o) => (
        <View key={o.offerId} style={s.option}>
          <View style={{ flex: 1 }}>
            <Text style={[type.titleMd, { color: color.onSurface }]}>{optionLabel(o)}</Text>
            {optionDetail(o) ? <Text style={[type.bodyMd, { color: color.onSurfaceVariant }]}>{optionDetail(o)}</Text> : null}
            <Text style={[type.monoMd, { color: color.onSurface }]} numberOfLines={2}>{`${fromPrice(o, false, feePerPax)} ${priceNoteText('kişi başı', feePerPax, o.currency)}`}</Text>
          </View>
          <Button title="Seç" onPress={() => onSelect(o)} />
        </View>
      )) : null}
    </View>
  );
}

/** Padding of the card face inside FlightGroupCard (the face owns its padding so its pressed tone fills the card top). */
export const FLIGHT_FACE_PADDING = space.lg;

const makeStyles = ({ color, radius, card }: Theme) => StyleSheet.create({
  card: { backgroundColor: card.backgroundColor, borderWidth: card.borderWidth, borderColor: card.borderColor, borderRadius: radius.lg, overflow: 'hidden' },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  times: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  mid: { flex: 1, alignItems: 'center', gap: 2 },
  line: { alignSelf: 'stretch', height: 1 },
  tab: { fontVariant: ['tabular-nums'] },
  option: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: MIN_TOUCH, paddingHorizontal: space.lg, paddingVertical: space.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.outlineVariant },
});
