'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { AvailableSeat } from '@/lib/flight';
import {
  assignSeat, cabinPriceText, chosenSeatText, DECK_LABEL, FACILITY_LABEL, layoutFromOffer, layoutFromSeats, layoutSeatA11yLabel,
  layoutSeats, nextPassengerWithoutSeat, passengerSeatText, scrollEdges, seatOwner, seatPriceText, seatState, seatTypeLabel, segmentTabText, shortTry,
  toggleOfferSeat, offerPassengerTabText, segmentSeatsByPassenger, EXIT_ROW_TEXT, seatForPassenger, internalCabinPriceText, internalSeatPriceText, type ChosenOfferSeat, type FacilityKind, type LayoutCabin, type LayoutCell, type LayoutSeat, type OfferSeatMap, type SeatState,
} from '@/lib/seat-map';
import { useT } from '@/lib/i18n-context';

const FOCUS = 'outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface';

const LOOK: Record<SeatState, string> = {
  free: 'border-outline bg-surface-container-lowest text-on-surface-variant hover:bg-primary-container hover:text-on-primary-container active:scale-95',
  mine: 'border-primary bg-primary text-on-primary active:scale-95',
  other: 'border-primary bg-primary-container text-on-primary-container cursor-not-allowed',
  occupied: 'border-surface-container-high bg-surface-container-high text-on-surface-variant cursor-not-allowed',
  notAllowed: 'border-outline-variant bg-surface-container-lowest text-on-surface-variant opacity-35 cursor-not-allowed',
};

const CELL = 'h-10 w-10 sm:h-11 sm:w-11';
const GAP = 'gap-0.5 sm:gap-1';

function Cross() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round">
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

function Check({ className = 'h-5 w-5' }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12l5 5 9-10" />
    </svg>
  );
}

/** Material Symbols names (the app's icon font) of the facilities. */
const FACILITY_ICON: Record<FacilityKind, string> = { LAVATORY: 'wc', GALLEY: 'restaurant', CLOSET: 'checkroom', STAIRS: 'stairs', BASSINET: 'crib' };

type SeatRender = (seat: LayoutSeat, key: string) => ReactNode;

/** One cabin block: letters on top, row number in the first aisle; exit rows and wing bands when `bands`. */
function CabinBlock({ cabin, priceText, renderSeat, bands }: { cabin: LayoutCabin; priceText: string | null; renderSeat: SeatRender; bands: boolean }) {
  const { t } = useT();
  const firstWing = cabin.rows.findIndex(r => r.wing);
  const cell = (c: LayoutCell, key: string, stretch: boolean) => {
    if (c.kind === 'seat') return renderSeat(c.seat, key);
    if (c.kind === 'facility') {
      return (
        <span key={key} role="img" aria-label={t(FACILITY_LABEL[c.facility])}
          className={`flex h-10 flex-col items-center justify-center rounded-md bg-surface-container px-0.5 text-[10px] leading-tight text-on-surface-variant sm:h-11 ${stretch ? 'flex-1' : 'w-10 sm:w-11'}`}>
          <span aria-hidden="true" className="material-symbols-outlined text-base leading-none">{FACILITY_ICON[c.facility]}</span>
          <span aria-hidden="true" className="line-clamp-2 text-center">{t(FACILITY_LABEL[c.facility])}</span>
        </span>
      );
    }
    return <span key={key} className={stretch ? 'h-10 flex-1 sm:h-11' : CELL} aria-hidden="true" />;
  };
  return (
    <div className="space-y-1">
      <h4 className="flex items-baseline justify-between gap-3 border-b border-outline-variant px-2 pb-1 text-sm font-semibold text-on-surface">
        <span>{t(seatTypeLabel(cabin.seatType))}</span>
        {priceText && <span className="text-xs font-normal tabular-nums text-on-surface-variant">{priceText}</span>}
      </h4>
      <div className={`flex items-center justify-center ${bands ? 'px-1.5' : ''}`} aria-hidden="true">
        {cabin.letters.map((ls, i) => (
          <div key={i} className="flex items-center">
            {i > 0 && <span className="w-6 sm:w-7" />}
            <div className={`flex ${GAP}`}>{ls.map((l, k) => <span key={k} className="w-10 text-center text-xs text-on-surface-variant sm:w-11">{l}</span>)}</div>
          </div>
        ))}
      </div>
      {cabin.rows.map((r, ri) => (
        <div key={ri}>
          {bands && ri === firstWing && <p className="text-[11px] text-on-surface-variant" aria-hidden="true">{t('Kanat')}</p>}
          {r.exitRow && (
            <p className="flex justify-between text-[11px] font-bold text-error" aria-hidden="true"><span>{t('Acil çıkış')}</span><span>{t('Acil çıkış')}</span></p>
          )}
          <div className={`relative flex items-center justify-center ${bands ? 'px-1.5' : ''}`}>
            {bands && r.wing && <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1 rounded-full bg-outline" />}
            {cabin.letters.map((ls, si) => {
              const cells = r.sections[si] ?? [];
              const stretch = cells.length !== ls.length;
              return (
                <div key={si} className="flex items-center">
                  {/* Duffel (bands): the row number repeats in every aisle so it stays readable when a wide cabin is scrolled */}
                  {si > 0 && <span aria-hidden="true" className="w-6 text-center text-xs tabular-nums text-on-surface-variant sm:w-7">{(si === 1 || bands) && r.row != null ? r.row : ''}</span>}
                  <div className={`flex ${GAP}`} style={{ width: `calc(${ls.length} * var(--seat) + ${Math.max(0, ls.length - 1)} * var(--seat-gap))` }}>
                    {cells.map((c, k) => cell(c, `${si}-${k}`, stretch && c.kind !== 'seat'))}
                  </div>
                </div>
              );
            })}
            {bands && r.wing && <span aria-hidden="true" className="absolute inset-y-0 right-0 w-1 rounded-full bg-outline" />}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Seat size variables used by the section widths (40 px, 44 px from sm). */
const FRAME = 'mx-auto w-fit max-w-full space-y-4 rounded-b-2xl rounded-t-[96px] border border-outline-variant bg-surface-container-low px-1 pb-3 pt-10 [--seat-gap:2px] [--seat:40px] sm:[--seat-gap:4px] sm:[--seat:44px]';

function SeatMark({ state, passengers, owner, price }: { state: SeatState; passengers: number; owner: number; price: string | null }) {
  if (state === 'occupied') return <Cross />;
  if (state === 'mine' && passengers === 1) return <Check />;
  if (state === 'mine' || state === 'other') return <>{owner + 1}</>;
  if (price) return <span aria-hidden="true" className="text-[10px] font-semibold tabular-nums leading-none">{price}</span>;
  return null;
}

type LegendKey = 'free' | 'freeOfCharge' | 'paid' | 'mine' | 'other' | 'occupied' | 'notAllowed';
const LEGEND_TEXT: Record<LegendKey, string> = {
  free: 'Boş', freeOfCharge: 'Ücretsiz', paid: 'Ücretli', mine: 'Seçili', other: 'Diğer yolcu', occupied: 'Dolu', notAllowed: 'Tarifeye dahil değil',
};

function Legend({ items }: { items: LegendKey[] }) {
  const { t } = useT();
  const box = (k: LegendKey): [string, ReactNode] => {
    switch (k) {
      case 'mine': return [LOOK.mine, <Check key="c" className="h-3 w-3" />];
      case 'other': return [`${LOOK.other} text-[10px]`, '2'];
      case 'occupied': return [LOOK.occupied, <Cross key="x" />];
      case 'notAllowed': return [LOOK.notAllowed, null];
      case 'paid': return [`${LOOK.free} text-[10px] font-semibold`, '₺'];
      default: return [LOOK.free, null];
    }
  };
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-on-surface" aria-label={t('Açıklama')}>
      {items.map(k => {
        const [look, mark] = box(k);
        return <li key={k} className="flex items-center gap-2"><span aria-hidden="true" className={`flex h-5 w-5 items-center justify-center rounded border ${look}`}>{mark}</span>{t(LEGEND_TEXT[k])}</li>;
      })}
    </ul>
  );
}

export interface SeatMapProps {
  /** Every seat of the flight (occupied ones too). */
  seats: AvailableSeat[];
  /** Seat numbers this fare may take (offered cabin, free, priced at most the per-passenger price). */
  allowed: ReadonlySet<string>;
  /** Seat per passenger, '' = Otomatik. */
  chosen: string[];
  currency: string;
  onChange: (next: string[]) => void;
}

/** Top-down cabin seat map with passenger tabs (SEAT-MAP-CONTRACT.md, internal offers). */
export function SeatMap({ seats, allowed, chosen, onChange }: SeatMapProps) {
  const { t } = useT();
  const [active, setActive] = useState(0);
  const layout = useMemo(() => layoutFromSeats(seats), [seats]);
  const passengers = chosen.length;
  const current = Math.min(active, Math.max(0, passengers - 1));

  function pick(seat: LayoutSeat, state: SeatState) {
    if (state === 'mine') { onChange(assignSeat(chosen, current, '')); return; }
    if (state !== 'free') return;
    const next = assignSeat(chosen, current, seat.seatNumber);
    onChange(next);
    setActive(nextPassengerWithoutSeat(next, current));
  }

  const renderSeat: SeatRender = (seat, key) => {
    const state = seatState(seat, current, chosen, allowed);
    const owner = seatOwner(chosen, seat.seatNumber);
    const disabled = state === 'other' || state === 'occupied' || state === 'notAllowed';
    return (
      <button key={key} type="button" disabled={disabled} onClick={() => pick(seat, state)} aria-pressed={state === 'mine'}
        aria-label={layoutSeatA11yLabel(seat, internalSeatPriceText(state, t), state, owner, passengers, t)} title={internalSeatPriceText(state, t) ? `${seat.seatNumber} · ${internalSeatPriceText(state, t)}` : seat.seatNumber}
        className={`flex ${CELL} items-center justify-center rounded-md rounded-t-xl border text-sm font-semibold transition ${LOOK[state]} ${FOCUS}`}>
        <SeatMark state={state} passengers={passengers} owner={owner} price={null} />
      </button>
    );
  };

  return (
    <section aria-labelledby="seat-map-title" className="space-y-3 sm:rounded-lg sm:border sm:border-outline-variant sm:p-3">
      <div>
        <h3 id="seat-map-title" className="text-sm font-semibold text-on-surface">{t('Koltuk seçimi (isteğe bağlı)')}</h3>
        <p className="text-xs text-on-surface-variant">{t('Seçmezseniz koltuğunuz bilet düzenlenirken otomatik atanır.')}</p>
      </div>
      {passengers > 1 ? (
        <div role="tablist" aria-label={t('Yolcular')} className="flex flex-wrap gap-2">
          {chosen.map((seat, i) => (
            <button key={i} type="button" role="tab" aria-selected={i === current} onClick={() => setActive(i)}
              className={`min-h-10 rounded-full border px-3 text-sm font-medium ${FOCUS} ${i === current ? 'border-primary bg-primary text-on-primary' : 'border-outline-variant bg-surface-container-lowest text-on-surface hover:bg-surface-container'}`}>
              {passengerSeatText(i, seat, t)}
            </button>
          ))}
        </div>
      ) : (
        <p className="text-sm font-medium text-on-surface">{t('Koltuğunuz: {seat}', { seat: chosen[0] || t('Otomatik') })}</p>
      )}
      <button type="button" disabled={(chosen[current] ?? '') === ''} onClick={() => onChange(assignSeat(chosen, current, ''))}
        className={`min-h-10 rounded-lg border border-outline-variant px-3 text-sm font-medium text-primary hover:bg-surface-container disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS}`}>
        {t('Koltuğu otomatik ata')}
      </button>
      <Legend items={['free', 'mine', ...(passengers > 1 ? ['other' as const] : []), 'occupied', 'notAllowed']} />
      <div className={FRAME}>
        {layout.cabins.map(cabin => (
          <CabinBlock key={cabin.seatType} cabin={cabin} bands={false} renderSeat={renderSeat}
            priceText={internalCabinPriceText(cabin, allowed, t)} />
        ))}
      </div>
    </section>
  );
}

export const NO_SEAT_MAP_TEXT = 'Bu uçuşta koltuğunuzu havayolu check-in sırasında atar.';
export const SCROLL_HINT_TEXT = 'Kabinin devamı için yana kaydırın.';

/** Duffel frame: never narrower than its seats, so a wide cabin scrolls in its wrapper instead of being squeezed. */
const OFFER_FRAME = FRAME.replace('max-w-full', 'min-w-max');

type Edges = { overflow: boolean; start: boolean; end: boolean };

/** Tracks whether a horizontal scroller overflows and which side has more content; returns the edges and a callback ref. */
function useScrollEdges(): [Edges, (el: HTMLDivElement | null) => void] {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const [edges, setEdges] = useState<Edges>({ overflow: false, start: false, end: false });
  useEffect(() => {
    if (!el) return;
    const update = () => {
      const next = scrollEdges(el.scrollWidth, el.clientWidth, el.scrollLeft);
      setEdges(prev => (prev.overflow === next.overflow && prev.start === next.start && prev.end === next.end ? prev : next));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    el.addEventListener('scroll', update, { passive: true });
    return () => { ro.disconnect(); el.removeEventListener('scroll', update); };
  }, [el]);
  return [edges, setEl];
}

export interface OfferSeatMapProps {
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
  /** PERSONA-FIXES-CONTRACT 7.4: per passenger, true when exit row seats are not for them (lib/seat-map exitRowBarred). */
  exitBarred?: boolean[];
}

/** Duffel seat map (SEAT-MAP-CONTRACT 6.4, D112): one optional seat per segment and passenger; passenger, segment and deck tabs. */
export function OfferSeatMapSection({ map, loading, failed, chosen, onChange, notice, passengers: paxCount = 1, exitBarred }: OfferSeatMapProps) {
  const passengers = Math.max(1, paxCount);
  const { t } = useT();
  const [paxTab, setPaxTab] = useState(0);
  const pax = Math.min(paxTab, passengers - 1);
  const [segTab, setSegTab] = useState(0);
  const [deckTab, setDeckTab] = useState<number | null>(null);
  const segments = map?.segments ?? [];
  const seg = segments[Math.min(segTab, Math.max(0, segments.length - 1))];
  const layout = useMemo(() => (seg ? layoutFromOffer(seg) : { cabins: [], decks: [] }), [seg]);
  const deck = deckTab != null && layout.decks.includes(deckTab) ? deckTab : (layout.decks[0] ?? 0);
  const cabins = layout.cabins.filter(c => c.deck === deck);
  const bySeat = seg ? segmentSeatsByPassenger(chosen, seg.segmentIndex, passengers) : [''];
  // 7.4: a DUFFEL seat is available only to the passengers it is sold to (seatForPassenger)
  const available = useMemo(() => new Set(layoutSeats(layout).map(x => seatForPassenger(x, pax)).filter(x => x.available && x.price != null).map(x => x.seatNumber)), [layout, pax]);
  const [edges, scrollerRef] = useScrollEdges();

  const title = <h3 id="offer-seat-map-title" className="text-sm font-semibold text-on-surface">{t('Koltuk seçimi (isteğe bağlı)')}</h3>;
  if (loading) {
    return (
      <section aria-labelledby="offer-seat-map-title" aria-busy="true" className="space-y-3" data-testid="offer-seat-map-loading">
        {title}
        <div className="h-5 w-3/5 animate-pulse rounded bg-surface-container-high motion-reduce:animate-none" />
        <div className="h-56 animate-pulse rounded-2xl bg-surface-container-high motion-reduce:animate-none" />
      </section>
    );
  }
  if (failed || !seg) {
    return (
      <section aria-labelledby="offer-seat-map-title" className="space-y-1" data-testid="offer-seat-map-none">
        {title}
        <p className="text-xs text-on-surface-variant">{t(NO_SEAT_MAP_TEXT)}</p>
      </section>
    );
  }

  const renderSeat: SeatRender = (mapSeat, key) => {
    const seat = seatForPassenger(mapSeat, pax);
    const raw = seatState(seat, pax, bySeat, available);
    // 7.4: an exit row seat is not selectable for this passenger (a seat they already hold stays removable)
    const exitBlocked = seat.exitRow && !!exitBarred?.[pax] && raw === 'free';
    const state = exitBlocked ? 'notAllowed' : raw;
    const owner = seatOwner(bySeat, seat.seatNumber);
    const disabled = state !== 'free' && state !== 'mine';
    const priceText = seat.price != null ? seatPriceText(seat.price, t) : null;
    return (
      <button key={key} type="button" disabled={disabled} aria-pressed={state === 'mine'}
        aria-label={exitBlocked ? t('Koltuk {seat}, acil çıkış sırası. {rule}', { seat: seat.seatNumber, rule: t(EXIT_ROW_TEXT) }) : layoutSeatA11yLabel(seat, priceText, state, owner, passengers, t)} title={exitBlocked ? t(EXIT_ROW_TEXT) : priceText ? `${seat.seatNumber} · ${priceText}` : seat.seatNumber}
        onClick={() => onChange(toggleOfferSeat(chosen, seg.segmentIndex, seat, pax))}
        className={`flex ${CELL} items-center justify-center rounded-md rounded-t-xl border text-sm font-semibold transition ${LOOK[state]} ${FOCUS}`}>
        <SeatMark state={state} passengers={passengers} owner={owner} price={seat.price != null && seat.price > 0 ? shortTry(seat.price) : null} />
      </button>
    );
  };

  const tab = (on: boolean) => `min-h-10 rounded-full border px-3 text-sm font-medium ${FOCUS} ${on ? 'border-primary bg-primary text-on-primary' : 'border-outline-variant bg-surface-container-lowest text-on-surface hover:bg-surface-container'}`;

  return (
    <section aria-labelledby="offer-seat-map-title" className="space-y-3 sm:rounded-lg sm:border sm:border-outline-variant sm:p-3" data-testid="offer-seat-map">
      {title}
      {notice && <p role="alert" className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{notice}</p>}
      {exitBarred?.[pax] && layoutSeats(layout).some(x => x.exitRow) && (
        <p className="text-xs text-on-surface-variant" data-testid="offer-seat-exit-row">{passengers > 1 ? t('{number}. yolcu: {rule}', { number: pax + 1, rule: t(EXIT_ROW_TEXT) }) : t(EXIT_ROW_TEXT)}</p>
      )}
      {passengers > 1 && (
        <div role="tablist" aria-label={t('Yolcular')} className="flex flex-wrap gap-2" data-testid="offer-seat-passengers">
          {Array.from({ length: passengers }, (_, i) => (
            <button key={i} type="button" role="tab" aria-selected={i === pax} onClick={() => setPaxTab(i)} className={tab(i === pax)}>
              {offerPassengerTabText(i, bySeat[i] ?? '', t)}
            </button>
          ))}
        </div>
      )}
      {segments.length > 1 && (
        <div role="tablist" aria-label={t('Uçuşlar')} className="flex flex-wrap gap-2">
          {segments.map((g, i) => (
            <button key={g.segmentIndex} type="button" role="tab" aria-selected={g === seg} onClick={() => { setSegTab(i); setDeckTab(null); }} className={tab(g === seg)}>
              {segmentTabText(g, t)}
            </button>
          ))}
        </div>
      )}
      {layout.decks.length > 1 && (
        <div role="tablist" aria-label={t('Katlar')} className="flex flex-wrap gap-2">
          {layout.decks.map(d => (
            <button key={d} type="button" role="tab" aria-selected={d === deck} onClick={() => setDeckTab(d)} className={tab(d === deck)}>{DECK_LABEL(d, t)}</button>
          ))}
        </div>
      )}
      {chosen.length > 0 && (
        <div className="space-y-3" data-testid="offer-seat-summary">
          {chosen.map(c => {
            const g = segments.find(x => x.segmentIndex === c.segmentIndex);
            const disclosures = g ? layoutSeats(layoutFromOffer(g)).find(x => x.seatNumber === c.designator)?.disclosures ?? [] : [];
            const who = c.passengerIndex ?? 0;
            const head = [passengers > 1 ? t('{number}. yolcu', { number: who + 1 }) : null, segments.length > 1 && g ? segmentTabText(g, t) : null].filter(Boolean).join(' · ');
            return (
              <div key={`${c.segmentIndex}-${who}`} className="space-y-1">
                {head && <p className="text-xs text-on-surface-variant">{head}</p>}
                <p className="text-sm font-medium text-on-surface">{chosenSeatText(c.designator, c.price, t)}</p>
                {disclosures.length > 0 && (
                  <div className="text-xs text-on-surface-variant">
                    <p className="font-semibold text-on-surface">{t('Havayolunun notu')}</p>
                    {disclosures.map((d, k) => <p key={k}>{d}</p>)}
                  </div>
                )}
                <button type="button" onClick={() => onChange(chosen.filter(x => x !== c))}
                  className={`min-h-10 rounded-lg border border-outline-variant px-3 text-sm font-medium text-primary hover:bg-surface-container ${FOCUS}`}>
                  {t('Koltuğu kaldırın')}
                </button>
              </div>
            );
          })}
        </div>
      )}
      <Legend items={['free', 'freeOfCharge', 'paid', 'mine', ...(passengers > 1 ? ['other' as const] : []), 'occupied']} />
      {edges.overflow && <p id="offer-seat-map-scroll" className="text-xs text-on-surface-variant">{t(SCROLL_HINT_TEXT)}</p>}
      <div className="relative">
        <div ref={scrollerRef} className={`overflow-x-auto ${edges.overflow ? `pb-2 rounded-b-2xl ${FOCUS}` : ''}`}
          {...(edges.overflow ? { tabIndex: 0, role: 'region', 'aria-label': t('Kabin'), 'aria-describedby': 'offer-seat-map-scroll' } : {})}>
          <div className={OFFER_FRAME}>
            {cabins.map((cabin, i) => (
              <CabinBlock key={`${cabin.seatType}-${i}`} cabin={cabin} bands renderSeat={renderSeat}
                priceText={cabin.minPrice != null && cabin.maxPrice != null ? cabinPriceText({ minPrice: cabin.minPrice, maxPrice: cabin.maxPrice }, v => seatPriceText(v, t)) : null} />
            ))}
          </div>
        </div>
        {edges.start && <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 w-8 bg-gradient-to-r from-surface-container-low to-transparent" />}
        {edges.end && <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-surface-container-low to-transparent" />}
      </div>
    </section>
  );
}
