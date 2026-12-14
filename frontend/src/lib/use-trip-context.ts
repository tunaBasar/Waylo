'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { planApi } from './plan';
import { readTripContext, writeTripContext, type TripContext, type TripPatch, type TripSource } from './trip-context';

/**
 * Prefill of one search form (TRIP-CONTEXT-CONTRACT.md section 3). `enabled` is false when the URL already carries the
 * search. `load` maps the context to a setter (null: nothing to fill); the setter runs only while the form is untouched.
 * Runs on mount and again on window focus when the context changed. Never searches by itself.
 */
export function useTripPrefill(enabled: boolean, load: (ctx: TripContext) => Promise<(() => void) | null>) {
  const [filled, setFilled] = useState(false);
  const touchedRef = useRef(false);
  const lastAt = useRef(0);
  const loadRef = useRef(load);
  useEffect(() => { loadRef.current = load; });

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const run = () => {
      if (touchedRef.current) return;
      const ctx = readTripContext();
      if (!ctx || ctx.at === lastAt.current) return;
      const at = ctx.at;
      // lastAt is set only once this run's result is used: React StrictMode (dev) runs the effect twice and the first
      // run's cleanup drops its result, so marking the context as seen before that would skip the real run.
      void loadRef.current(ctx).then(apply => {
        if (!alive || touchedRef.current) return;
        lastAt.current = at;
        if (!apply) return;
        apply();
        setFilled(true);
      }).catch(() => undefined);
    };
    run();
    const onVisible = () => { if (document.visibilityState === 'visible') run(); };
    window.addEventListener('focus', run);
    document.addEventListener('visibilitychange', onVisible);
    return () => { alive = false; window.removeEventListener('focus', run); document.removeEventListener('visibilitychange', onVisible); };
  }, [enabled]);

  /** The customer edited the form: no refill, the hint goes away. */
  const touch = useCallback(() => { touchedRef.current = true; setFilled(false); }, []);
  return { filled, touch };
}

/** Writes the context; best effort, never throws. */
export function saveTrip(patch: TripPatch, source: TripSource): void {
  try { writeTripContext(patch, source); } catch { /* ignore */ }
}

/** Airport search results for a city (empty on failure). */
export async function airportsOf(city: string | undefined) {
  if (!city?.trim()) return null;
  try { return (await planApi.airports(city)).data ?? []; } catch { return null; }
}

/** Terminal cities for a city (empty on failure). */
export async function busCitiesOf(city: string | undefined) {
  if (!city?.trim()) return null;
  try { return ((await planApi.terminals(city)).data ?? []).map(t => t.city); } catch { return null; }
}

/** Car branches found for a city (null on failure). */
export async function branchesOf(city: string | undefined) {
  if (!city?.trim()) return null;
  try { return (await planApi.branches(city)).data ?? []; } catch { return null; }
}

/** Flight search writer: from/to codes with their labels; the destination city is added when the airport is known. */
export function saveFlightTrip(p: { from: string; fromLabel: string; to: string; toLabel: string; date: string; returnDate: string | null; adults?: number; childAges?: number[]; infantAges?: number[] }) {
  const air = (code: string, title: string) => ({ code, title });
  // FLIGHT-CHILDREN-CONTRACT 5: a search with a count writes its party; no ages removes stored ones.
  const party = p.adults ? { adults: p.adults, childAges: p.childAges ?? null, infantAges: p.infantAges ?? null } : {};
  saveTrip({ origin: { airport: air(p.from, p.fromLabel) }, airport: air(p.to, p.toLabel), start: p.date, end: p.returnDate ?? null, ...party }, 'FLIGHT');
  void Promise.all([airportsOf(p.to), airportsOf(p.from)]).then(([toList, fromList]) => {
    const toCity = toList?.find(a => a.iataCode.toUpperCase() === p.to.toUpperCase())?.city;
    const fromCity = fromList?.find(a => a.iataCode.toUpperCase() === p.from.toUpperCase())?.city;
    const ctx = readTripContext();
    if (!ctx || ctx.source !== 'FLIGHT' || ctx.airport?.code !== p.to.toUpperCase()) return;
    if (!toCity && !fromCity) return;
    saveTrip({
      ...(toCity ? { city: toCity, airport: air(p.to, p.toLabel) } : {}),
      ...(fromCity ? { origin: { city: fromCity, airport: air(p.from, p.fromLabel) } } : {}),
    }, 'FLIGHT');
  });
}
