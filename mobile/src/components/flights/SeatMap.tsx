import { useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View, type LayoutChangeEvent, type ViewStyle } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable } from '@/components/Tap';
import { Button } from '@/components/ui';
import { money } from '@/features/format';
import type { AvailableSeat } from '@/features/flights/seats';
import {
  buildCabins, cabinPriceText, nextPassengerWithoutSeat, assignSeat, passengerSeatText, seatA11yLabel, seatCellSize, seatOwner,
  seatState, seatTypeLabel, type SeatCell, type SeatState,
} from '@/features/flights/seatMap';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';

const AISLE = 28;
const GAP = space.xs;
const MAX_SEAT = MIN_TOUCH;
const FRAME_PAD = space.xs;

export interface SeatMapProps {
  /** Every seat of the flight (occupied ones too). */
  seats: AvailableSeat[];
  /** Seat numbers this fare may take (allowedSeats). */
  allowed: ReadonlySet<string>;
  /** Seat per passenger, '' = Otomatik. */
  chosen: string[];
  currency: string;
  /** New seat list for all passengers. */
  onChange: (next: string[]) => void;
}

/** Top-down cabin seat map with passenger tabs (SEAT-MAP-CONTRACT.md). */
export function SeatMap({ seats, allowed, chosen, currency, onChange }: SeatMapProps) {
  const s = useStyles(makeStyles);
  const { color } = useTheme();
  const [active, setActive] = useState(0);
  const [width, setWidth] = useState(0);
  const cabins = useMemo(() => buildCabins(seats), [seats]);
  const passengers = chosen.length;
  const current = Math.min(active, Math.max(0, passengers - 1));
  const columns = Math.max(0, ...cabins.map((c) => c.leftLetters.length + c.rightLetters.length));
  const size = seatCellSize(width, columns, AISLE, GAP, MIN_TOUCH, MAX_SEAT);
  const fmt = (v: number) => money(v, currency);

  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width - 2 * FRAME_PAD - 2);

  const pick = (cell: SeatCell<AvailableSeat>, state: SeatState) => {
    if (state === 'mine') { onChange(assignSeat(chosen, current, '')); return; }
    if (state !== 'free') return;
    const next = assignSeat(chosen, current, cell.seat.seatNumber);
    onChange(next);
    setActive(nextPassengerWithoutSeat(next, current));
  };

  const seatBox = (cell: SeatCell<AvailableSeat> | null, key: string) => {
    if (!cell) return <View key={key} style={{ width: size, height: size }} />;
    const state = seatState(cell.seat, current, chosen, allowed);
    const owner = seatOwner(chosen, cell.seat.seatNumber);
    const look = state === 'mine' ? s.mine : state === 'other' ? s.other : state === 'occupied' ? s.occupied : s.free;
    const fg = state === 'mine' ? color.seatSelectedFg : state === 'other' ? color.onPrimaryContainer : color.onSurfaceVariant;
    const disabled = state === 'other' || state === 'occupied' || state === 'notAllowed';
    return (
      <Pressable key={key} accessibilityRole="button"
        accessibilityLabel={seatA11yLabel(cell, fmt(cell.seat.price), state, owner, passengers)}
        accessibilityState={{ selected: state === 'mine', disabled }} disabled={disabled} onPress={() => pick(cell, state)}
        style={[s.seat, look, { width: size, height: size, borderTopLeftRadius: size * 0.36, borderTopRightRadius: size * 0.36 }, state === 'notAllowed' && s.muted]}>
        {state === 'occupied' ? (
          <MaterialCommunityIcons name="close" size={18} color={fg} accessibilityElementsHidden importantForAccessibility="no" />
        ) : state === 'mine' && passengers === 1 ? (
          <MaterialCommunityIcons name="check" size={20} color={fg} accessibilityElementsHidden importantForAccessibility="no" />
        ) : state === 'mine' || state === 'other' ? (
          <Text style={[s.seatText, { color: fg }]}>{String(owner + 1)}</Text>
        ) : null}
      </Pressable>
    );
  };

  return (
    <View style={s.root}>
      <Text accessibilityRole="header" style={s.title}>Koltuk seçimi (isteğe bağlı)</Text>
      <Text style={s.hint}>Seçmezseniz koltuğunuz bilet düzenlenirken otomatik atanır.</Text>
      {passengers > 1 ? (
        <View style={s.tabs} accessibilityRole="tablist">
          {chosen.map((seat, i) => {
            const on = i === current;
            return (
              <Pressable key={i} accessibilityRole="tab" accessibilityState={{ selected: on }}
                accessibilityLabel={`${i + 1}. yolcu, koltuk ${seat || 'otomatik'}`} onPress={() => setActive(i)} style={[s.tab, on && s.tabOn]}>
                <Text style={[s.tabText, on && s.tabTextOn]}>{passengerSeatText(i, seat)}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : (
        <Text style={s.single}>{`Koltuğunuz: ${chosen[0] || 'Otomatik'}`}</Text>
      )}
      <Button kind="secondary" title="Koltuğu otomatik ata" disabled={(chosen[current] ?? '') === ''}
        onPress={() => onChange(assignSeat(chosen, current, ''))} />
      <Legend passengers={passengers} />
      <View style={s.frame} onLayout={onLayout}>
        {width > 0 ? cabins.map((cabin) => (
          <View key={cabin.seatType} style={s.cabin}>
            <View style={s.cabinHead} accessible accessibilityRole="header"
              accessibilityLabel={`${seatTypeLabel(cabin.seatType)} kabini, ${cabinPriceText(cabin, fmt)}`}>
              <Text style={s.cabinName}>{seatTypeLabel(cabin.seatType)}</Text>
              <Text style={s.cabinPrice}>{cabinPriceText(cabin, fmt)}</Text>
            </View>
            <View style={s.row} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <View style={s.block}>{cabin.leftLetters.map((l) => <Text key={l} style={[s.letter, { width: size }]}>{l}</Text>)}</View>
              <View style={{ width: AISLE }} />
              <View style={s.block}>{cabin.rightLetters.map((l) => <Text key={l} style={[s.letter, { width: size }]}>{l}</Text>)}</View>
            </View>
            {cabin.rows.map((r) => (
              <View key={r.row} style={s.row}>
                <View style={s.block}>{r.left.map((c, k) => seatBox(c, `l${k}`))}</View>
                <Text style={[s.rowNo, { width: AISLE }]} accessibilityElementsHidden importantForAccessibility="no">{r.row}</Text>
                <View style={s.block}>{r.right.map((c, k) => seatBox(c, `r${k}`))}</View>
              </View>
            ))}
          </View>
        )) : null}
      </View>
    </View>
  );
}

function Legend({ passengers }: { passengers: number }) {
  const s = useStyles(makeStyles);
  const { color } = useTheme();
  const items: { label: string; box: ViewStyle[]; mark: ReactNode }[] = [
    { label: 'Boş', box: [s.free], mark: null },
    { label: 'Seçili', box: [s.mine], mark: <MaterialCommunityIcons name="check" size={14} color={color.seatSelectedFg} /> },
    ...(passengers > 1 ? [{ label: 'Diğer yolcu', box: [s.other], mark: <Text style={[s.legendMark, { color: color.onPrimaryContainer }]}>2</Text> }] : []),
    { label: 'Dolu', box: [s.occupied], mark: <MaterialCommunityIcons name="close" size={14} color={color.onSurfaceVariant} /> },
    { label: 'Tarifeye dahil değil', box: [s.free, s.muted], mark: null },
  ];
  return (
    <View style={s.legend} accessible accessibilityLabel={`Açıklama: ${items.map((i) => i.label.toLocaleLowerCase('tr-TR')).join(', ')}`}>
      {items.map((i) => (
        <View key={i.label} style={s.legendItem}>
          <View style={[s.legendBox, ...i.box]} importantForAccessibility="no-hide-descendants">{i.mark}</View>
          <Text style={s.legendText}>{i.label}</Text>
        </View>
      ))}
    </View>
  );
}

const makeStyles = ({ color, type, radius }: Theme) => StyleSheet.create({
  root: { gap: space.md },
  title: { ...type.titleMd, color: color.onSurface },
  hint: { ...type.bodyMd, color: color.onSurfaceVariant },
  single: { ...type.labelLg, color: color.onSurface },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tab: { minHeight: MIN_TOUCH, paddingHorizontal: space.md, borderRadius: radius.full, borderWidth: 1, borderColor: color.outlineVariant, backgroundColor: color.surfaceLowest, justifyContent: 'center' },
  tabOn: { backgroundColor: color.primary, borderColor: color.primary },
  tabText: { ...type.labelLg, color: color.onSurface },
  tabTextOn: { color: color.onPrimary },
  legend: { flexDirection: 'row', flexWrap: 'wrap', rowGap: space.sm, columnGap: space.lg },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  legendBox: { width: 24, height: 24, borderRadius: radius.sm, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  legendMark: { ...type.labelSm },
  legendText: { ...type.labelSm, color: color.onSurface },
  frame: {
    borderWidth: 1, borderColor: color.outlineVariant, backgroundColor: color.surfaceLow, padding: FRAME_PAD, paddingTop: space.xxxl,
    borderTopLeftRadius: 96, borderTopRightRadius: 96, borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg, gap: space.lg,
  },
  cabin: { gap: GAP, alignItems: 'center' },
  cabinHead: { alignSelf: 'stretch', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingHorizontal: space.sm, paddingBottom: space.xs, borderBottomWidth: 1, borderBottomColor: color.outlineVariant },
  cabinName: { ...type.labelLg, color: color.onSurface },
  cabinPrice: { ...type.monoSm, color: color.onSurfaceVariant },
  row: { flexDirection: 'row', alignItems: 'center' },
  block: { flexDirection: 'row', gap: GAP },
  letter: { ...type.labelSm, color: color.onSurfaceVariant, textAlign: 'center' },
  rowNo: { ...type.monoSm, color: color.onSurfaceVariant, textAlign: 'center' },
  seat: { borderRadius: radius.sm, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  seatText: { ...type.labelLg },
  free: { backgroundColor: color.seatEmptyBg, borderColor: color.seatEmptyBorder },
  mine: { backgroundColor: color.seatSelectedBg, borderColor: color.seatSelectedBg },
  other: { backgroundColor: color.primaryContainer, borderColor: color.primary },
  occupied: { backgroundColor: color.surfaceHigh, borderColor: color.surfaceHigh },
  muted: { opacity: 0.35 },
});
