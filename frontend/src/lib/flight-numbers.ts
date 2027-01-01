/**
 * Persona i7: a connecting flight showed only its first flight number, so "PC2685" stood twice in the list with two
 * different durations. With segments the card names every flight and the stop: "PC2685 + PC2014, SAW aktarmalı".
 * Twin of mobile/src/features/flights/numbers.ts. Pure, import-free, unit tested.
 */
type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: TFn = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);

interface Numbered { flightNumber: string; segments?: readonly { flightNumber: string; arrivalAirport: string }[] | null }

export function flightNumbersText(o: Numbered, t: TFn = trT): string {
  const segs = o.segments ?? [];
  if (segs.length < 2) return o.flightNumber;
  const numbers = segs.map(s => s.flightNumber).join(' + ');
  const stops = segs.slice(0, -1).map(s => s.arrivalAirport).join(', ');
  return t('{numbers}, {stops} aktarmalı', { numbers, stops });
}
