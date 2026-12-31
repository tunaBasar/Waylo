/**
 * Live run 31.12: a Duffel test order has ticket numbers like "1", "2". Only a real e-ticket number (13 digits, IATA) is
 * shown; otherwise the booking reference (PNR) stands alone, and a test order says "TEST" instead of a number.
 * Twin of the other surface's copy, keep both identical.
 */
export interface TicketSource { ticketNumber?: string | null; ticketNumbers?: string[] | null }

/** The 13 digit numbers among the ticket fields (spaces and dashes ignored), in order, without repeats. */
export function realTicketNumbers(f: TicketSource | null | undefined): string[] {
  if (!f) return [];
  const all = f.ticketNumbers && f.ticketNumbers.length > 0 ? f.ticketNumbers : f.ticketNumber ? [f.ticketNumber] : [];
  const out: string[] = [];
  for (const raw of all) {
    const n = String(raw ?? '').replace(/[\s-]/g, '');
    if (/^\d{13}$/.test(n) && !out.includes(n)) out.push(n);
  }
  return out;
}

/** "E-bilet: ..." with real numbers, "E-bilet: TEST" for a test order without one, else null (the PNR is shown). */
export function eTicketText(f: TicketSource | null | undefined, testMode: boolean | null | undefined): string | null {
  const real = realTicketNumbers(f);
  if (real.length > 0) return `E-bilet: ${real.join(', ')}`;
  return testMode === true ? 'E-bilet: TEST' : null;
}
