/**
 * COMPANY-CUSTOMERS-CONTRACT 3.4 "Şirket bilgilerim" and "Muhasebeye gönder": pure texts and checks. Twin of
 * mobile/src/features/orders/company-profile.ts (same names, same behaviour).
 */

export const COMPANY_PROFILE_INTRO = 'Kurumsal fatura için kaydettiğiniz şirket bilgileri. Ödeme sayfasında Kurumsal seçtiğinizde bu bilgiler hazır gelir.';
export const ACCOUNTING_EMAIL_HINT = 'Ödenmiş siparişin belgesini "Muhasebeye gönder" ile bu adrese yollarsınız. Günde en fazla 5 gönderim.';
export const ACCOUNTING_SEND_LIMIT = 5;

export function validAccountingEmail(v: string): boolean {
  return v.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
}

/** "Faturayı hizmeti satan firma keser: X. Waylo fatura düzenlemez." with the known seller names, the general sentence otherwise. */
export function invoiceIssuerSentence(sellers: (string | null | undefined)[], t: (s: string, v?: Record<string, string | number>) => string = (s, v) => s.replace(/\{(\w+)\}/g, (m, k: string) => (v && k in v ? String(v[k]) : m))): string {
  const names = [...new Set(sellers.map(s => (s ?? '').trim()).filter(Boolean))];
  return names.length
    ? t('Faturayı hizmeti satan firma keser: {sellers}. Waylo fatura düzenlemez.', { sellers: names.join(', ') })
    : t('Faturayı hizmeti satan firma keser. Waylo fatura düzenlemez.');
}

export interface RepeatItem {
  vertical: string;
  flight?: { flightNumber?: string | null; segments?: { departureAirport: string; arrivalAirport: string; departureTime?: string | null }[] | null } | null;
}

/**
 * "Bu yolculuğu tekrar al" (y1): the flight search with the same route and number of passengers, the date is chosen
 * again and no price is copied. Round trip when a later leg goes back. null when the order has no flight route.
 */
export function repeatFlightSearch(items: RepeatItem[]): string | null {
  const legs = items.filter(i => i.vertical === 'FLIGHT' && i.flight?.segments && i.flight.segments.length > 0);
  if (legs.length === 0) return null;
  const first = legs[0].flight!;
  const segs = first.segments!;
  const from = segs[0].departureAirport, to = segs[segs.length - 1].arrivalAirport;
  if (!from || !to) return null;
  const adults = Math.max(1, Math.min(9, legs.filter(l => l.flight!.flightNumber === first.flightNumber).length));
  const back = legs.some(l => l.flight!.segments![0].departureAirport === to && l.flight!.segments![l.flight!.segments!.length - 1].arrivalAirport === from);
  return `/flights?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&adults=${adults}${back ? '&trip=round' : ''}`;
}

export const companyProfilePaths = {
  profile: '/api/orders/invoice-profile',
  sendToAccounting: (orderId: string) => `/api/orders/${encodeURIComponent(orderId)}/send-to-accounting`,
};
