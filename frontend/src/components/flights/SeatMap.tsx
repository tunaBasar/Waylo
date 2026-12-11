'use client';

import { useMemo, useState } from 'react';
import type { AvailableSeat } from '@/lib/flight';
import {
  assignSeat, buildCabins, cabinPriceText, nextPassengerWithoutSeat, passengerSeatText, seatA11yLabel, seatOwner, seatState, seatTypeLabel,
  type SeatCell, type SeatState,
} from '@/lib/seat-map';

const FOCUS = 'outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface';

const LOOK: Record<SeatState, string> = {
  free: 'border-outline bg-surface-container-lowest text-on-surface-variant hover:bg-primary-container hover:text-on-primary-container active:scale-95',
  mine: 'border-primary bg-primary text-on-primary active:scale-95',
  other: 'border-primary bg-primary-container text-on-primary-container cursor-not-allowed',
  occupied: 'border-surface-container-high bg-surface-container-high text-on-surface-variant cursor-not-allowed',
  notAllowed: 'border-outline-variant bg-surface-container-lowest text-on-surface-variant opacity-35 cursor-not-allowed',
};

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

/** Top-down cabin seat map with passenger tabs (SEAT-MAP-CONTRACT.md). */
export function SeatMap({ seats, allowed, chosen, currency, onChange }: SeatMapProps) {
  const [active, setActive] = useState(0);
  const cabins = useMemo(() => buildCabins(seats), [seats]);
  const passengers = chosen.length;
  const current = Math.min(active, Math.max(0, passengers - 1));
  const fmt = (v: number) => new Intl.NumberFormat('tr-TR', { style: 'currency', currency }).format(v);

  function pick(cell: SeatCell<AvailableSeat>, state: SeatState) {
    if (state === 'mine') { onChange(assignSeat(chosen, current, '')); return; }
    if (state !== 'free') return;
    const next = assignSeat(chosen, current, cell.seat.seatNumber);
    onChange(next);
    setActive(nextPassengerWithoutSeat(next, current));
  }

  function seatBox(cell: SeatCell<AvailableSeat> | null, key: string) {
    if (!cell) return <span key={key} className="h-10 w-10 sm:h-11 sm:w-11" aria-hidden="true" />;
    const state = seatState(cell.seat, current, chosen, allowed);
    const owner = seatOwner(chosen, cell.seat.seatNumber);
    const disabled = state === 'other' || state === 'occupied' || state === 'notAllowed';
    return (
      <button key={key} type="button" disabled={disabled} onClick={() => pick(cell, state)} aria-pressed={state === 'mine'}
        aria-label={seatA11yLabel(cell, fmt(cell.seat.price), state, owner, passengers)} title={`${cell.seat.seatNumber} · ${fmt(cell.seat.price)}`}
        className={`flex h-10 w-10 items-center justify-center rounded-md rounded-t-xl border text-sm font-semibold transition sm:h-11 sm:w-11 ${LOOK[state]} ${FOCUS}`}>
        {state === 'occupied' ? <Cross />
          : state === 'mine' && passengers === 1 ? <Check />
            : state === 'mine' || state === 'other' ? owner + 1 : null}
      </button>
    );
  }

  return (
    <section aria-labelledby="seat-map-title" className="space-y-3 sm:rounded-lg sm:border sm:border-outline-variant sm:p-3">
      <div>
        <h3 id="seat-map-title" className="text-sm font-semibold text-on-surface">Koltuk seçimi (isteğe bağlı)</h3>
        <p className="text-xs text-on-surface-variant">Seçmezseniz koltuğunuz bilet düzenlenirken otomatik atanır.</p>
      </div>
      {passengers > 1 ? (
        <div role="tablist" aria-label="Yolcular" className="flex flex-wrap gap-2">
          {chosen.map((seat, i) => (
            <button key={i} type="button" role="tab" aria-selected={i === current} onClick={() => setActive(i)}
              className={`min-h-10 rounded-full border px-3 text-sm font-medium ${FOCUS} ${i === current ? 'border-primary bg-primary text-on-primary' : 'border-outline-variant bg-surface-container-lowest text-on-surface hover:bg-surface-container'}`}>
              {passengerSeatText(i, seat)}
            </button>
          ))}
        </div>
      ) : (
        <p className="text-sm font-medium text-on-surface">Koltuğunuz: {chosen[0] || 'Otomatik'}</p>
      )}
      <button type="button" disabled={(chosen[current] ?? '') === ''} onClick={() => onChange(assignSeat(chosen, current, ''))}
        className={`min-h-10 rounded-lg border border-outline-variant px-3 text-sm font-medium text-primary hover:bg-surface-container disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS}`}>
        Koltuğu otomatik ata
      </button>
      <ul className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-on-surface" aria-label="Açıklama">
        <li className="flex items-center gap-2"><span aria-hidden="true" className={`h-5 w-5 rounded border ${LOOK.free}`} />Boş</li>
        <li className="flex items-center gap-2"><span aria-hidden="true" className={`flex h-5 w-5 items-center justify-center rounded border ${LOOK.mine}`}><Check className="h-3 w-3" /></span>Seçili</li>
        {passengers > 1 && <li className="flex items-center gap-2"><span aria-hidden="true" className={`flex h-5 w-5 items-center justify-center rounded border text-[10px] ${LOOK.other}`}>2</span>Diğer yolcu</li>}
        <li className="flex items-center gap-2"><span aria-hidden="true" className={`flex h-5 w-5 items-center justify-center rounded border ${LOOK.occupied}`}><Cross /></span>Dolu</li>
        <li className="flex items-center gap-2"><span aria-hidden="true" className={`h-5 w-5 rounded border ${LOOK.notAllowed}`} />Tarifeye dahil değil</li>
      </ul>
      <div className="mx-auto w-fit max-w-full space-y-4 rounded-b-2xl rounded-t-[96px] border border-outline-variant bg-surface-container-low px-1 pb-3 pt-10">
        {cabins.map(cabin => (
          <div key={cabin.seatType} className="space-y-1">
            <h4 className="flex items-baseline justify-between gap-3 border-b border-outline-variant px-2 pb-1 text-sm font-semibold text-on-surface">
              <span>{seatTypeLabel(cabin.seatType)}</span>
              <span className="text-xs font-normal tabular-nums text-on-surface-variant">{cabinPriceText(cabin, fmt)}</span>
            </h4>
            <div className="flex items-center justify-center" aria-hidden="true">
              <div className="flex gap-0.5 sm:gap-1">{cabin.leftLetters.map(l => <span key={l} className="w-10 text-center text-xs text-on-surface-variant sm:w-11">{l}</span>)}</div>
              <span className="w-6 sm:w-7" />
              <div className="flex gap-0.5 sm:gap-1">{cabin.rightLetters.map(l => <span key={l} className="w-10 text-center text-xs text-on-surface-variant sm:w-11">{l}</span>)}</div>
            </div>
            {cabin.rows.map(r => (
              <div key={r.row} className="flex items-center justify-center">
                <div className="flex gap-0.5 sm:gap-1">{r.left.map((c, k) => seatBox(c, `l${k}`))}</div>
                <span aria-hidden="true" className="w-6 text-center sm:w-7 text-xs tabular-nums text-on-surface-variant">{r.row}</span>
                <div className="flex gap-0.5 sm:gap-1">{r.right.map((c, k) => seatBox(c, `r${k}`))}</div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}
