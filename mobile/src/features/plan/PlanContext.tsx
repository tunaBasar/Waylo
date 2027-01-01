import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { useTrip } from '@/features/trip/TripContext';
import type { PackagePreset } from '@/features/packages/curatedPackages';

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
  /** D118: the plan was started from a ready-made package ("Paketi planla"); every step preselects its parts. */
  curatedPackage?: PackagePreset;
  /** D115: children (2-17) and infants (0-1) of the plan form; flight legs carry them. */
  childAges?: number[];
  infantAges?: number[];
  /** PERSONA-FIXES 13.5: rooms the traveller changed; absent = follow the party (features/hotels/roomsParty). */
  rooms?: number;
  /** z4: total budget (TL) of "Tarihim ve bütçem belli"; the cart and the Bütçe tab compare it, never a block */
  budget?: number;
}
/** Everything "Paketi planla" writes at once (CURATED-PACKAGES-CONTRACT 7). */
export interface PackagePlanStart { hotel: PlanHotel; checkIn: string; checkOut: string; adults: number; preset: PackagePreset }
export interface PlanRoute { mode: PlanTransport; origin: { key: string; title: string; value: string }; dest?: string | null }
export type PlanLeg = 'OUT' | 'RETURN';

interface PlanState {
  plan: Plan | null;
  startPlan(city: string, adults: number, from?: string, maxPrice?: number | null, ages?: { childAges?: number[]; infantAges?: number[]; rooms?: number }): void;
  /** Also starts a plan in the hotel city when none is active (a hotel screen opened directly). */
  setStay(stay: { hotel: PlanHotel; checkIn: string; checkOut: string; adults?: number; childAges?: number[]; infantAges?: number[]; rooms?: number }): void;
  setTransport(t: PlanTransport): void;
  setLeg(l: PlanLeg): void;
  setRoute(r: PlanRoute): void;
  clearPlan(): void;
  /** Replaces the plan with a package plan: city, adults, hotel, dates, transport mode and the preset. */
  startPackagePlan(s: PackagePlanStart): void;
  /** Drops only the package preset (the plan itself stays). */
  clearPackage(): void;
  /** z4: sets or (null) removes the plan's total budget */
  setBudget(b: number | null): void;
}

const noop = () => {};
/** Without a provider (unit tests of single screens) there is simply no active plan. */
const Ctx = createContext<PlanState>({ plan: null, startPlan: noop, setStay: noop, setTransport: noop, setLeg: noop, setRoute: noop, clearPlan: noop, startPackagePlan: noop, clearPackage: noop, setBudget: noop });

/** In-memory only (never persisted): survives the login detour (SessionScope keeps it for guest to user), not a logout or an app restart. */
export function PlanProvider({ children }: { children: ReactNode }) {
  const [plan, setPlan] = useState<Plan | null>(null);
  const startPlan = useCallback((city: string, adults: number, from?: string, maxPrice?: number | null, ages?: { childAges?: number[]; infantAges?: number[]; rooms?: number }) => {
    const childAges = ages?.childAges ?? [];
    const infantAges = ages?.infantAges ?? [];
    const same = (a: number[] | undefined, b: number[]) => (a ?? []).join(',') === b.join(',');
    setPlan((cur) => (cur && cur.city === city && cur.adults === adults && cur.from === from && (cur.maxPrice ?? null) === (maxPrice ?? null)
      && same(cur.childAges, childAges) && same(cur.infantAges, infantAges) && cur.rooms === ages?.rooms
      ? cur : { city, adults, from, maxPrice: maxPrice ?? null, ...(childAges.length ? { childAges } : {}), ...(infantAges.length ? { infantAges } : {}), ...(ages?.rooms ? { rooms: ages.rooms } : {}) }));
  }, []);
  const { writeTrip } = useTrip();
  const setStay = useCallback((s: { hotel: PlanHotel; checkIn: string; checkOut: string; adults?: number; childAges?: number[]; infantAges?: number[]; rooms?: number }) => {
    // A stay chosen in the planner also fills the search tabs afterwards (TRIP-CONTEXT-CONTRACT 3).
    writeTrip({ source: 'HOTEL', city: s.hotel.city, start: s.checkIn, end: s.checkOut, ...(s.adults ? { adults: s.adults } : {}) });
    setPlan((cur) => ({
      ...(cur ?? {
        city: s.hotel.city, adults: s.adults ?? 2,
        // 8.2: a plan started on the hotel screen keeps the party of its address
        ...(s.childAges?.length ? { childAges: s.childAges } : {}), ...(s.infantAges?.length ? { infantAges: s.infantAges } : {}),
        ...(s.rooms ? { rooms: s.rooms } : {}),
      }),
      ...(s.rooms ? { rooms: s.rooms } : {}),
      ...(s.adults ? { adults: s.adults } : {}),
      hotel: s.hotel, checkIn: s.checkIn, checkOut: s.checkOut, leg: 'OUT', route: undefined,
      // A different hotel leaves the package.
      curatedPackage: cur?.curatedPackage && cur.hotel?.id === s.hotel.id ? cur.curatedPackage : undefined,
    }));
  }, [writeTrip]);
  const setTransport = useCallback((t: PlanTransport) => setPlan((cur) => (cur ? { ...cur, transport: t, leg: cur.transport === t ? cur.leg : 'OUT' } : cur)), []);
  const setLeg = useCallback((l: PlanLeg) => setPlan((cur) => (cur ? { ...cur, leg: l } : cur)), []);
  const setRoute = useCallback((r: PlanRoute) => setPlan((cur) => (cur ? { ...cur, route: r } : cur)), []);
  const clearPlan = useCallback(() => setPlan(null), []);
  const startPackagePlan = useCallback((s: PackagePlanStart) => {
    writeTrip({ source: 'HOTEL', city: s.hotel.city, start: s.checkIn, end: s.checkOut, adults: s.adults });
    const mode = s.preset.transportMode;
    setPlan({
      city: s.hotel.city, adults: s.adults, from: s.checkIn, maxPrice: null,
      hotel: s.hotel, checkIn: s.checkIn, checkOut: s.checkOut, leg: 'OUT',
      transport: mode === 'FLIGHT' ? 'FLIGHT' : mode === 'BUS' ? 'BUS' : s.preset.carBranchId ? 'CAR' : 'SELF',
      curatedPackage: s.preset,
    });
  }, [writeTrip]);
  const clearPackage = useCallback(() => setPlan((cur) => (cur && cur.curatedPackage ? { ...cur, curatedPackage: undefined } : cur)), []);
  const setBudget = useCallback((b: number | null) => setPlan((cur) => {
    if (!cur) return cur;
    const { budget: _b, ...rest } = cur; void _b;
    return b ? { ...rest, budget: b } : rest;
  }), []);
  const value = useMemo(() => ({ plan, startPlan, setStay, setTransport, setLeg, setRoute, clearPlan, startPackagePlan, clearPackage, setBudget }), [plan, startPlan, setStay, setTransport, setLeg, setRoute, clearPlan, startPackagePlan, clearPackage, setBudget]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const usePlan = (): PlanState => useContext(Ctx);

/** The plan has a hotel and dates (the transport and car steps need them). */
export function activeStay(plan: Plan | null): (Plan & { hotel: PlanHotel; checkIn: string; checkOut: string }) | null {
  return plan && plan.hotel && plan.checkIn && plan.checkOut ? { ...plan, hotel: plan.hotel, checkIn: plan.checkIn, checkOut: plan.checkOut } : null;
}
