import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { useTrip } from '@/features/trip/TripContext';

export type PlanTransport = 'FLIGHT' | 'BUS' | 'CAR' | 'SELF';
export interface PlanHotel { id: string; name: string; city: string }
export interface Plan {
  city: string;
  adults: number;
  /** First day of the discover window: the hotel calendar starts here. */
  from?: string;
  /** Nightly budget cap of the discover search (null/absent = no limit). */
  maxPrice?: number | null;
  hotel?: PlanHotel;
  checkIn?: string;
  checkOut?: string;
  transport?: PlanTransport;
  /** Which transport leg the traveller is choosing (two-leg flow, TRIP-FLOW section 2). Absent = outbound. */
  leg?: PlanLeg;
  /** Departure place chosen on the transport step (kept for the return leg; place names only, no personal data). */
  route?: PlanRoute;
}
export interface PlanRoute { mode: PlanTransport; origin: { key: string; title: string; value: string }; dest?: string | null }
export type PlanLeg = 'OUT' | 'RETURN';

interface PlanState {
  plan: Plan | null;
  startPlan(city: string, adults: number, from?: string, maxPrice?: number | null): void;
  /** Also starts a plan in the hotel city when none is active (a hotel screen opened directly). */
  setStay(stay: { hotel: PlanHotel; checkIn: string; checkOut: string; adults?: number }): void;
  setTransport(t: PlanTransport): void;
  setLeg(l: PlanLeg): void;
  setRoute(r: PlanRoute): void;
  clearPlan(): void;
}

const noop = () => {};
/** Without a provider (unit tests of single screens) there is simply no active plan. */
const Ctx = createContext<PlanState>({ plan: null, startPlan: noop, setStay: noop, setTransport: noop, setLeg: noop, setRoute: noop, clearPlan: noop });

/** In-memory only (never persisted, holds no personal data): survives the login detour, not an app restart. */
export function PlanProvider({ children }: { children: ReactNode }) {
  const [plan, setPlan] = useState<Plan | null>(null);
  const startPlan = useCallback((city: string, adults: number, from?: string, maxPrice?: number | null) => {
    setPlan((cur) => (cur && cur.city === city && cur.adults === adults && cur.from === from && (cur.maxPrice ?? null) === (maxPrice ?? null) ? cur : { city, adults, from, maxPrice: maxPrice ?? null }));
  }, []);
  const { writeTrip } = useTrip();
  const setStay = useCallback((s: { hotel: PlanHotel; checkIn: string; checkOut: string; adults?: number }) => {
    // A stay chosen in the planner also fills the search tabs afterwards (TRIP-CONTEXT-CONTRACT 3).
    writeTrip({ source: 'HOTEL', city: s.hotel.city, start: s.checkIn, end: s.checkOut, ...(s.adults ? { adults: s.adults } : {}) });
    setPlan((cur) => ({
      ...(cur ?? { city: s.hotel.city, adults: s.adults ?? 2 }),
      ...(s.adults ? { adults: s.adults } : {}),
      hotel: s.hotel, checkIn: s.checkIn, checkOut: s.checkOut, leg: 'OUT', route: undefined,
    }));
  }, [writeTrip]);
  const setTransport = useCallback((t: PlanTransport) => setPlan((cur) => (cur ? { ...cur, transport: t, leg: cur.transport === t ? cur.leg : 'OUT' } : cur)), []);
  const setLeg = useCallback((l: PlanLeg) => setPlan((cur) => (cur ? { ...cur, leg: l } : cur)), []);
  const setRoute = useCallback((r: PlanRoute) => setPlan((cur) => (cur ? { ...cur, route: r } : cur)), []);
  const clearPlan = useCallback(() => setPlan(null), []);
  const value = useMemo(() => ({ plan, startPlan, setStay, setTransport, setLeg, setRoute, clearPlan }), [plan, startPlan, setStay, setTransport, setLeg, setRoute, clearPlan]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const usePlan = (): PlanState => useContext(Ctx);

/** The plan has a hotel and dates (the transport and car steps need them). */
export function activeStay(plan: Plan | null): (Plan & { hotel: PlanHotel; checkIn: string; checkOut: string }) | null {
  return plan && plan.hotel && plan.checkIn && plan.checkOut ? { ...plan, hotel: plan.hotel, checkIn: plan.checkIn, checkOut: plan.checkOut } : null;
}
