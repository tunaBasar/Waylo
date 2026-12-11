import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useFocusEffect } from 'expo-router';
import { mergeTrip, type Trip, type TripSource, type TripWrite } from '@/features/trip/trip';

interface TripState {
  trip: Trip | null;
  writeTrip(w: TripWrite): void;
}

const noop = () => {};
/** Without a provider (unit tests of single screens) there is no trip context: nothing is prefilled. */
const Ctx = createContext<TripState>({ trip: null, writeTrip: noop });

/** In memory only, next to PlanProvider (TRIP-CONTEXT-CONTRACT 1): survives tab switches and the login detour, not a restart. */
export function TripProvider({ children }: { children: ReactNode }) {
  const [trip, setTrip] = useState<Trip | null>(null);
  const writeTrip = useCallback((w: TripWrite) => setTrip((cur) => mergeTrip(cur, w, Date.now())), []);
  const value = useMemo(() => ({ trip, writeTrip }), [trip, writeTrip]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useTrip = (): TripState => useContext(Ctx);

/**
 * Prefill of one search form (contract 3). `apply` fills the untouched form from the trip and returns whether any
 * field came from it (it may be async; `alive()` turns false once the customer edits meanwhile). Runs on focus (mount
 * included) when the trip changed since the last prefill. `blocked` = route params or restored state won. `own` = the
 * form's own vertical: a trip this form wrote itself (its own search) is not filled back in, the tab already shows it.
 */
export function useTripPrefill(apply: (t: Trip, alive: () => boolean) => boolean | Promise<boolean>, blocked = false, own?: TripSource) {
  const { trip } = useTrip();
  const [filled, setFilled] = useState(false);
  const touchedRef = useRef(blocked);
  const lastAt = useRef<number | null>(null);
  const tripRef = useRef(trip);
  const applyRef = useRef(apply);
  // Declared before the focus effect so it runs first: the focus callback always sees the latest trip and apply.
  useEffect(() => { tripRef.current = trip; applyRef.current = apply; });
  useFocusEffect(useCallback(() => {
    const t = tripRef.current;
    if (!t || touchedRef.current || lastAt.current === t.at) return;
    lastAt.current = t.at;
    if (own && t.source === own) return;
    const alive = () => !touchedRef.current;
    void Promise.resolve(applyRef.current(t, alive)).then((any) => { if (any && alive()) setFilled(true); }, noop);
  }, [own]));
  /** The customer edited the form: no refill, the hint goes away. */
  const touch = useCallback(() => { touchedRef.current = true; setFilled(false); }, []);
  return { filled, touch };
}
