/** The two-letter airline code of an offer for a logo that cannot load: the first segment's carrier, else the flight number's prefix. Twin of mobile/src/features/flights/airlineCode.ts. */
export function airlineCodeOf(o: { flightNumber?: string | null; segments?: readonly { carrierIata?: string | null }[] | null }): string | null {
  const seg = o.segments?.[0]?.carrierIata?.trim();
  if (seg && /^[A-Z0-9]{2}$/i.test(seg)) return seg.toUpperCase();
  const m = /^([A-Z0-9]{2})\d/i.exec((o.flightNumber ?? '').trim());
  return m ? m[1].toUpperCase() : null;
}
