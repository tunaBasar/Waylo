import { useMemo, useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable } from '@/components/Tap';
import { Button } from '@/components/ui';
import type { AvailableSeat } from '@/features/flights/seats';
import {
  assignSeat, cabinPriceText, chosenSeatText, DECK_LABEL, FACILITY_LABEL, layoutColumns, layoutFromOffer, layoutFromSeats, layoutSeatA11yLabel,
  layoutSeats, nextPassengerWithoutSeat, passengerSeatText, scrollEdges, seatCellSize, seatOwner, seatPriceText, seatState, seatTypeLabel, segmentTabText,
  offerPassengerTabText, segmentSeatsByPassenger, shortTry, toggleOfferSeat, EXIT_ROW_TEXT, seatForPassenger, internalCabinPriceText, internalSeatPriceText, type ChosenOfferSeat, type FacilityKind, type LayoutCabin, type LayoutCell, type LayoutSeat, type OfferSeatMap,
  type SeatState,
} from '@/features/flights/seatMap';
import { MIN_TOUCH, space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles, useTheme } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';
import { trT, type TFn } from '@/i18n/i18n';

const t: TFn = trT;

const AISLE = 28;
const GAP = space.xs;
/** Duffel maps: tighter seat gap so a 3-3 cabin plus the wing bands fits a 360 dp phone. */
const DUFFEL_GAP = 2;
const BAND = 4;
const MAX_SEAT = MIN_TOUCH;
const FRAME_PAD = space.xs;
/** Width of the soft fade on the side of a wide Duffel cabin that has more seats. */
const FADE = 32;
export const SCROLL_HINT_TEXT = t('Kabinin devamı için yana kaydırın.');

const FACILITY_ICON: Record<FacilityKind, keyof typeof MaterialCommunityIcons.glyphMap> = {
  LAVATORY: 'human-male-female', GALLEY: 'silverware-fork-knife', CLOSET: 'hanger', STAIRS: 'stairs', BASSINET: 'baby-carriage',
};

type SeatRender = (seat: LayoutSeat, key: string) => ReactNode;

/** One cabin block of a layout: letters on top, row number in the first aisle, exit and wing marks (Duffel only). */
function CabinBlock({ cabin, size, gap, priceText, renderSeat, bands }: {
  cabin: LayoutCabin; size: number; gap: number; priceText: string | null; renderSeat: SeatRender; bands: boolean;
}) {
  const s = useStyles(makeStyles);
  const { t, locale } = useT();
  const sectionWidth = (n: number) => n * size + Math.max(0, n - 1) * gap;
  const firstWing = cabin.rows.findIndex((r) => r.wing);
  const cell = (c: LayoutCell, key: string, stretch: boolean) => {
    if (c.kind === 'seat') return renderSeat(c.seat, key);
    if (c.kind === 'facility') {
      return (
        <View key={key} accessible accessibilityLabel={t(FACILITY_LABEL[c.facility])}
          style={[s.facility, stretch ? { flex: 1, height: size } : { width: size, height: size }]}>
          <MaterialCommunityIcons name={FACILITY_ICON[c.facility]} size={16} color={s.facilityText.color as string} accessibilityElementsHidden importantForAccessibility="no" />
          <Text style={s.facilityText} numberOfLines={2} adjustsFontSizeToFit importantForAccessibility="no">{t(FACILITY_LABEL[c.facility])}</Text>
        </View>
      );
    }
    return <View key={key} style={stretch ? { flex: 1, height: size } : { width: size, height: size }} />;
  };
  const aisle = (i: number, text: string | null) => (
    // Duffel (bands): the row number repeats in every aisle so it stays readable when a wide cabin is scrolled
    <Text key={`a${i}`} style={[s.rowNo, { width: AISLE }]} accessibilityElementsHidden importantForAccessibility="no">{i === 0 || bands ? text ?? '' : ''}</Text>
  );
  return (
    <View style={s.cabin}>
      <View style={s.cabinHead} accessible accessibilityRole="header"
        accessibilityLabel={priceText ? t('{cabin} kabini, {price}', { cabin: seatTypeLabel(cabin.seatType, t), price: priceText }) : t('{cabin} kabini', { cabin: seatTypeLabel(cabin.seatType, t) })}>
        <Text style={s.cabinName}>{seatTypeLabel(cabin.seatType, t)}</Text>
        {priceText ? <Text style={s.cabinPrice}>{priceText}</Text> : null}
      </View>
      <View style={[s.row, bands && s.bandPad]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {cabin.letters.map((ls, i) => (
          <View key={i} style={s.row}>
            {i > 0 ? <View style={{ width: AISLE }} /> : null}
            <View style={[s.block, { gap }]}>{ls.map((l, k) => <Text key={k} style={[s.letter, { width: size }]}>{l}</Text>)}</View>
          </View>
        ))}
      </View>
      {cabin.rows.map((r, ri) => (
        <View key={ri} style={s.rowWrap}>
          {bands && ri === firstWing ? <Text style={s.wingCaption} importantForAccessibility="no">{t('Kanat')}</Text> : null}
          {r.exitRow ? (
            <View style={s.exitLine} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <Text style={s.exitText}>{t('Acil çıkış')}</Text>
              <Text style={s.exitText}>{t('Acil çıkış')}</Text>
            </View>
          ) : null}
          <View style={[s.row, bands && s.bandPad]}>
            {bands && r.wing ? <View style={[s.band, { left: 0 }]} /> : null}
            {cabin.letters.map((ls, si) => {
              const cells = r.sections[si] ?? [];
              const stretch = cells.length !== ls.length;
              return (
                <View key={si} style={s.row}>
                  {si > 0 ? aisle(si - 1, r.row != null ? String(r.row) : null) : null}
                  <View style={[s.block, { gap, width: sectionWidth(ls.length) }]}>{cells.map((c, k) => cell(c, `${si}-${k}`, stretch && c.kind !== 'seat'))}</View>
                </View>
              );
            })}
            {bands && r.wing ? <View style={[s.band, { right: 0 }]} /> : null}
          </View>
        </View>
      ))}
    </View>
  );
}

function SeatMark({ state, color, passengers, owner, price }: { state: SeatState; color: string; passengers: number; owner: number; price: string | null }) {
  const s = useStyles(makeStyles);
  if (state === 'occupied') return <MaterialCommunityIcons name="close" size={18} color={color} accessibilityElementsHidden importantForAccessibility="no" />;
  if (state === 'mine' && passengers === 1) return <MaterialCommunityIcons name="check" size={20} color={color} accessibilityElementsHidden importantForAccessibility="no" />;
  if (state === 'mine' || state === 'other') return <Text style={[s.seatText, { color }]}>{String(owner + 1)}</Text>;
  if (price) return <Text style={[s.seatPrice, { color }]} numberOfLines={1} adjustsFontSizeToFit importantForAccessibility="no">{price}</Text>;
  return null;
}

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

/** Top-down cabin seat map with passenger tabs (SEAT-MAP-CONTRACT.md, internal offers). */
const tOrNull = (t: (text: string) => string, text: string | null): string | null => (text ? t(text) : null);

export function SeatMap({ seats, allowed, chosen, onChange }: SeatMapProps) {
  const s = useStyles(makeStyles);
  const { color } = useTheme();
  const { t, locale } = useT();
  const [active, setActive] = useState(0);
  const [width, setWidth] = useState(0);
  const layout = useMemo(() => layoutFromSeats(seats), [seats]);
  const passengers = chosen.length;
  const current = Math.min(active, Math.max(0, passengers - 1));
  const columns = layoutColumns(layout).columns;
  const size = seatCellSize(width, columns, AISLE, GAP, MIN_TOUCH, MAX_SEAT);

  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width - 2 * FRAME_PAD - 2);

  const pick = (seat: LayoutSeat, state: SeatState) => {
    if (state === 'mine') { onChange(assignSeat(chosen, current, '')); return; }
    if (state !== 'free') return;
    const next = assignSeat(chosen, current, seat.seatNumber);
    onChange(next);
    setActive(nextPassengerWithoutSeat(next, current));
  };

  const renderSeat: SeatRender = (seat, key) => {
    const state = seatState(seat, current, chosen, allowed);
    const owner = seatOwner(chosen, seat.seatNumber);
    const look = state === 'mine' ? s.mine : state === 'other' ? s.other : state === 'occupied' ? s.occupied : s.free;
    const fg = state === 'mine' ? color.seatSelectedFg : state === 'other' ? color.onPrimaryContainer : color.onSurfaceVariant;
    const disabled = state === 'other' || state === 'occupied' || state === 'notAllowed';
    return (
      <Pressable key={key} accessibilityRole="button"
        accessibilityLabel={layoutSeatA11yLabel(seat, tOrNull(t, internalSeatPriceText(state)), state, owner, passengers, t, locale)}
        accessibilityState={{ selected: state === 'mine', disabled }} disabled={disabled} onPress={() => pick(seat, state)}
        style={[s.seat, look, { width: size, height: size, borderTopLeftRadius: size * 0.36, borderTopRightRadius: size * 0.36 }, state === 'notAllowed' && s.muted]}>
        <SeatMark state={state} color={fg} passengers={passengers} owner={owner} price={null} />
      </Pressable>
    );
  };

  return (
    <View style={s.root}>
      <Text accessibilityRole="header" style={s.title}>{t('Koltuk seçimi (isteğe bağlı)')}</Text>
      <Text style={s.hint}>{t('Seçmezseniz koltuğunuz bilet düzenlenirken otomatik atanır.')}</Text>
      {passengers > 1 ? (
        <View style={s.tabs} accessibilityRole="tablist">
          {chosen.map((seat, i) => {
            const on = i === current;
            return (
              <Pressable key={i} accessibilityRole="tab" accessibilityState={{ selected: on }}
                accessibilityLabel={seat ? t('{number}. yolcu, koltuk {seat}', { number: i + 1, seat }) : t('{number}. yolcu, koltuk otomatik', { number: i + 1 })} onPress={() => setActive(i)} style={[s.tab, on && s.tabOn]}>
                <Text style={[s.tabText, on && s.tabTextOn]}>{passengerSeatText(i, seat, t)}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : (
        <Text style={s.single}>{t('Koltuğunuz: {seat}', { seat: chosen[0] || t('Otomatik') })}</Text>
      )}
      <Button kind="secondary" title={t('Koltuğu otomatik ata')} disabled={(chosen[current] ?? '') === ''}
        onPress={() => onChange(assignSeat(chosen, current, ''))} />
      <Legend items={internalLegend(passengers)} />
      <View style={s.frame} onLayout={onLayout}>
        {width > 0 ? layout.cabins.map((cabin) => (
          <CabinBlock key={cabin.seatType} cabin={cabin} size={size} gap={GAP} bands={false} renderSeat={renderSeat}
            priceText={tOrNull(t, internalCabinPriceText(cabin, allowed))} />
        )) : null}
      </View>
    </View>
  );
}

type LegendKey = 'free' | 'paid' | 'freeOfCharge' | 'mine' | 'other' | 'occupied' | 'notAllowed';
const LEGEND_TEXT: Record<LegendKey, string> = {
  free: t('Boş'), freeOfCharge: t('Ücretsiz'), paid: t('Ücretli'), mine: t('Seçili'), other: t('Diğer yolcu'), occupied: t('Dolu'), notAllowed: t('Tarifeye dahil değil'),
};
const internalLegend = (passengers: number): LegendKey[] => ['free', 'mine', ...(passengers > 1 ? ['other' as const] : []), 'occupied', 'notAllowed'];

function Legend({ items }: { items: LegendKey[] }) {
  const s = useStyles(makeStyles);
  const { t, locale } = useT();
  const { color } = useTheme();
  const look: Record<LegendKey, { box: ViewStyle[]; mark: ReactNode }> = {
    free: { box: [s.free], mark: null },
    freeOfCharge: { box: [s.free], mark: null },
    paid: { box: [s.free], mark: <Text style={[s.legendMark, { color: color.onSurfaceVariant }]}>₺</Text> },
    mine: { box: [s.mine], mark: <MaterialCommunityIcons name="check" size={14} color={color.seatSelectedFg} /> },
    other: { box: [s.other], mark: <Text style={[s.legendMark, { color: color.onPrimaryContainer }]}>2</Text> },
    occupied: { box: [s.occupied], mark: <MaterialCommunityIcons name="close" size={14} color={color.onSurfaceVariant} /> },
    notAllowed: { box: [s.free, s.muted], mark: null },
  };
  return (
    <View style={s.legend} accessible accessibilityLabel={t('Açıklama: {items}', { items: items.map((i) => t(LEGEND_TEXT[i]).toLocaleLowerCase(locale)).join(', ') })}>
      {items.map((i) => (
        <View key={i} style={s.legendItem}>
          <View style={[s.legendBox, ...look[i].box]} importantForAccessibility="no-hide-descendants">{look[i].mark}</View>
          <Text style={s.legendText}>{t(LEGEND_TEXT[i])}</Text>
        </View>
      ))}
    </View>
  );
}

export const NO_SEAT_MAP_TEXT = t('Bu uçuşta koltuğunuzu havayolu check-in sırasında atar.');

/** Soft fade from the frame colour to transparent, over the edge of a scrolled cabin. */
function EdgeFade({ side, tint }: { side: 'left' | 'right'; tint: string }) {
  const id = `seatFade-${side}`;
  return (
    <View pointerEvents="none" style={[{ position: 'absolute', top: 0, bottom: 0, width: FADE }, side === 'left' ? { left: 0 } : { right: 0 }]}
      accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={id} x1={side === 'left' ? '0' : '1'} y1="0" x2={side === 'left' ? '1' : '0'} y2="0">
            <Stop offset="0" stopColor={tint} stopOpacity={1} />
            <Stop offset="1" stopColor={tint} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

export interface OfferSeatMapProps {
  /** null while loading. */
  map: OfferSeatMap | null;
  loading: boolean;
  /** The map could not be read: the booking goes on without a seat. */
  failed: boolean;
  chosen: ChosenOfferSeat[];
  onChange: (next: ChosenOfferSeat[]) => void;
  /** Error shown above the map (SEAT_UNAVAILABLE). */
  notice?: string | null;
  /** Adults of the booking (D112): passenger tabs from 2, each passenger one seat per segment. */
  passengers?: number;
  /** PERSONA-FIXES-CONTRACT 7.4: per passenger, true when exit row seats are not for them (seatMap exitRowBarred). */
  exitBarred?: boolean[];
}

/** Duffel seat map (SEAT-MAP-CONTRACT 6.4, D112): one optional seat per segment and passenger; passenger, segment and deck tabs. */
export function OfferSeatMapSection({ map, loading, failed, chosen, onChange, notice, passengers: paxCount = 1, exitBarred }: OfferSeatMapProps) {
  const s = useStyles(makeStyles);
  const { color } = useTheme();
  const { t, locale } = useT();
  const passengers = Math.max(1, paxCount);
  const [paxTab, setPaxTab] = useState(0);
  const pax = Math.min(paxTab, passengers - 1);
  const [segTab, setSegTab] = useState(0);
  const [deckTab, setDeckTab] = useState<number | null>(null);
  const segments = map?.segments ?? [];
  const seg = segments[Math.min(segTab, Math.max(0, segments.length - 1))];
  const layout = useMemo(() => (seg ? layoutFromOffer(seg) : { cabins: [], decks: [] }), [seg]);
  const deck = deckTab != null && layout.decks.includes(deckTab) ? deckTab : (layout.decks[0] ?? 0);
  const cabins = layout.cabins.filter((c) => c.deck === deck);
  const bySeat = seg ? segmentSeatsByPassenger(chosen, seg.segmentIndex, passengers) : [''];
  // 7.4: a DUFFEL seat is available only to the passengers it is sold to (seatForPassenger)
  const available = useMemo(() => new Set(layoutSeats(layout).map((x) => seatForPassenger(x, pax)).filter((x) => x.available && x.price != null).map((x) => x.seatNumber)), [layout, pax]);
  const [frameW, setFrameW] = useState(0);
  const [contentW, setContentW] = useState(0);
  const [offset, setOffset] = useState(0);
  const edges = scrollEdges(contentW, frameW, offset);
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => setOffset(e.nativeEvent.contentOffset.x);

  const header = <Text accessibilityRole="header" style={s.title}>{t('Koltuk seçimi (isteğe bağlı)')}</Text>;
  if (loading) {
    return (
      <View style={s.root} accessibilityLabel={t('Koltuk haritası yükleniyor')} accessible>
        {header}
        <View style={[s.skeleton, { height: 20, width: '60%' }]} />
        <View style={[s.skeleton, { height: 220 }]} />
      </View>
    );
  }
  if (failed || !seg) {
    return (
      <View style={s.root}>
        {header}
        <Text style={s.hint}>{t(NO_SEAT_MAP_TEXT)}</Text>
      </View>
    );
  }

  const renderSeat: SeatRender = (mapSeat, key) => {
    const seat = seatForPassenger(mapSeat, pax);
    const raw = seatState(seat, pax, bySeat, available);
    // 7.4: an exit row seat is not selectable for this passenger (a seat they already hold stays removable)
    const exitBlocked = seat.exitRow && !!exitBarred?.[pax] && raw === 'free';
    const state = exitBlocked ? 'notAllowed' : raw;
    const owner = seatOwner(bySeat, seat.seatNumber);
    const fg = state === 'mine' ? color.seatSelectedFg : state === 'other' ? color.onPrimaryContainer : color.onSurfaceVariant;
    const disabled = state !== 'free' && state !== 'mine';
    const priceText = seat.price != null ? seatPriceText(seat.price, t, locale) : null;
    return (
      <Pressable key={key} accessibilityRole="button" accessibilityLabel={exitBlocked ? t('Koltuk {number}, acil çıkış sırası. {note}', { number: seat.seatNumber, note: t(EXIT_ROW_TEXT) }) : layoutSeatA11yLabel(seat, priceText, state, owner, passengers, t, locale)}
        accessibilityState={{ selected: state === 'mine', disabled }} disabled={disabled}
        onPress={() => onChange(toggleOfferSeat(chosen, seg.segmentIndex, seat, pax))}
        style={[s.seat, state === 'mine' ? s.mine : state === 'other' ? s.other : state === 'occupied' ? s.occupied : s.free,
          { width: MIN_TOUCH, height: MIN_TOUCH, borderTopLeftRadius: MIN_TOUCH * 0.36, borderTopRightRadius: MIN_TOUCH * 0.36 }, exitBlocked && s.muted]}>
        <SeatMark state={state} color={fg} passengers={passengers} owner={owner} price={seat.price != null && seat.price > 0 ? shortTry(seat.price, locale) : null} />
      </Pressable>
    );
  };

  return (
    <View style={s.root}>
      {header}
      {notice ? <Text style={s.notice} accessibilityLiveRegion="polite">{notice}</Text> : null}
      {exitBarred?.[pax] && layoutSeats(layout).some((x) => x.exitRow) ? <Text style={s.hint}>{passengers > 1 ? t('{number}. yolcu: {note}', { number: pax + 1, note: t(EXIT_ROW_TEXT) }) : t(EXIT_ROW_TEXT)}</Text> : null}
      {passengers > 1 ? (
        <View style={s.tabs} accessibilityRole="tablist">
          {Array.from({ length: passengers }, (_, i) => {
            const on = i === pax;
            const seatHere = bySeat[i] ?? '';
            return (
              <Pressable key={i} accessibilityRole="tab" accessibilityState={{ selected: on }}
                accessibilityLabel={seatHere ? t('{number}. yolcu, koltuk {seat}', { number: i + 1, seat: seatHere }) : t('{number}. yolcu, koltuk seçilmedi', { number: i + 1 })} onPress={() => setPaxTab(i)} style={[s.tab, on && s.tabOn]}>
                <Text style={[s.tabText, on && s.tabTextOn]}>{offerPassengerTabText(i, seatHere, t)}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      {segments.length > 1 ? (
        <View style={s.tabs} accessibilityRole="tablist">
          {segments.map((g, i) => {
            const on = g === seg;
            return (
              <Pressable key={g.segmentIndex} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => { setSegTab(i); setDeckTab(null); }} style={[s.tab, on && s.tabOn]}>
                <Text style={[s.tabText, on && s.tabTextOn]}>{segmentTabText(g, t)}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      {layout.decks.length > 1 ? (
        <View style={s.tabs} accessibilityRole="tablist">
          {layout.decks.map((d) => {
            const on = d === deck;
            return (
              <Pressable key={d} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => setDeckTab(d)} style={[s.tab, on && s.tabOn]}>
                <Text style={[s.tabText, on && s.tabTextOn]}>{DECK_LABEL(d, t)}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      {chosen.length > 0 ? (
        <View style={s.summary}>
          {chosen.map((c) => {
            const g = segments.find((x) => x.segmentIndex === c.segmentIndex);
            const disclosures = g ? layoutSeats(layoutFromOffer(g)).find((x) => x.seatNumber === c.designator)?.disclosures ?? [] : [];
            const who = c.passengerIndex ?? 0;
            const head = [passengers > 1 ? t('{number}. yolcu', { number: who + 1 }) : null, segments.length > 1 && g ? segmentTabText(g, t) : null].filter(Boolean).join(' · ');
            return (
              <View key={`${c.segmentIndex}-${who}`} style={s.summaryItem}>
                {head ? <Text style={s.hint}>{head}</Text> : null}
                <Text style={s.single}>{chosenSeatText(c.designator, c.price, t, locale)}</Text>
                {disclosures.length > 0 ? (
                  <View>
                    <Text style={s.noteHead}>{t('Havayolunun notu')}</Text>
                    {disclosures.map((d, k) => <Text key={k} style={s.hint}>{d}</Text>)}
                  </View>
                ) : null}
                <Button kind="secondary" title={t('Koltuğu kaldırın')} onPress={() => onChange(chosen.filter((x) => x !== c))} />
              </View>
            );
          })}
        </View>
      ) : null}
      <Legend items={['free', 'freeOfCharge', 'paid', 'mine', ...(passengers > 1 ? ['other' as const] : []), 'occupied']} />
      {edges.overflow ? <Text style={s.hint}>{t(SCROLL_HINT_TEXT)}</Text> : null}
      <View style={s.frame}>
        <View>
          <ScrollView horizontal contentContainerStyle={[s.scroll, edges.overflow && s.scrollPad]} showsHorizontalScrollIndicator={edges.overflow}
            persistentScrollbar={edges.overflow} onScroll={onScroll} scrollEventThrottle={32}
            onLayout={(e) => setFrameW(e.nativeEvent.layout.width)} onContentSizeChange={(w) => setContentW(w)}>
            <View style={s.cabins}>
              {cabins.map((cabin, i) => (
                <CabinBlock key={`${cabin.seatType}-${i}`} cabin={cabin} size={MIN_TOUCH} gap={DUFFEL_GAP} bands renderSeat={renderSeat}
                  priceText={cabin.minPrice != null && cabin.maxPrice != null ? cabinPriceText({ minPrice: cabin.minPrice, maxPrice: cabin.maxPrice }, seatPriceText) : null} />
              ))}
            </View>
          </ScrollView>
          {edges.start ? <EdgeFade side="left" tint={color.surfaceLow} /> : null}
          {edges.end ? <EdgeFade side="right" tint={color.surfaceLow} /> : null}
        </View>
      </View>
    </View>
  );
}

const makeStyles = ({ color, type, radius }: Theme) => StyleSheet.create({
  root: { gap: space.md },
  title: { ...type.titleMd, color: color.onSurface },
  hint: { ...type.bodyMd, color: color.onSurfaceVariant },
  notice: { ...type.bodyMd, color: color.onErrorContainer, backgroundColor: color.errorContainer, padding: space.sm, borderRadius: radius.sm },
  single: { ...type.labelLg, color: color.onSurface },
  noteHead: { ...type.labelLg, color: color.onSurface, marginTop: space.xs },
  summary: { gap: space.md },
  summaryItem: { gap: space.sm },
  skeleton: { backgroundColor: color.surfaceHigh, borderRadius: radius.md },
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
  scroll: { flexGrow: 1, justifyContent: 'center' },
  /** Room for the scroll indicator under the last row. */
  scrollPad: { paddingBottom: space.sm },
  cabins: { gap: space.lg },
  cabin: { gap: GAP, alignItems: 'center' },
  cabinHead: { alignSelf: 'stretch', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingHorizontal: space.sm, paddingBottom: space.xs, borderBottomWidth: 1, borderBottomColor: color.outlineVariant },
  cabinName: { ...type.labelLg, color: color.onSurface },
  cabinPrice: { ...type.monoSm, color: color.onSurfaceVariant },
  rowWrap: { alignSelf: 'stretch', alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'center' },
  bandPad: { paddingHorizontal: BAND + 2 },
  band: { position: 'absolute', top: 0, bottom: 0, width: BAND, borderRadius: BAND / 2, backgroundColor: color.outline },
  wingCaption: { ...type.labelSm, color: color.onSurfaceVariant, alignSelf: 'flex-start' },
  exitLine: { alignSelf: 'stretch', flexDirection: 'row', justifyContent: 'space-between' },
  exitText: { ...type.labelSm, color: color.error, fontWeight: '700' },
  block: { flexDirection: 'row', gap: GAP },
  letter: { ...type.labelSm, color: color.onSurfaceVariant, textAlign: 'center' },
  rowNo: { ...type.monoSm, color: color.onSurfaceVariant, textAlign: 'center' },
  seat: { borderRadius: radius.sm, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  seatText: { ...type.labelLg },
  seatPrice: { ...type.labelSm, fontSize: 10, paddingHorizontal: 1 },
  facility: { borderRadius: radius.sm, backgroundColor: color.surfaceContainer, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2 },
  facilityText: { ...type.labelSm, fontSize: 10, lineHeight: 12, color: color.onSurfaceVariant, textAlign: 'center' },
  free: { backgroundColor: color.seatEmptyBg, borderColor: color.seatEmptyBorder },
  mine: { backgroundColor: color.seatSelectedBg, borderColor: color.seatSelectedBg },
  other: { backgroundColor: color.primaryContainer, borderColor: color.primary },
  occupied: { backgroundColor: color.surfaceHigh, borderColor: color.surfaceHigh },
  muted: { opacity: 0.35 },
});
