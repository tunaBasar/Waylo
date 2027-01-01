/** Pure helpers for accessible names of repeated buttons and cards (PERSONA-FIXES-CONTRACT 3.4). The visible text comes first. */

// DECISIONS-3112-CONTRACT 9.3: `t` comes last; the inline default keeps the Turkish output and no imports.
type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: TFn = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);

/** Whole amounts without kuruş ("₺2.900"), otherwise always two decimals ("₺2.470,80", never "₺2.470,8"). */
const lira = (v: number, currency: string, locale = 'tr-TR') => {
  const whole = Math.round(v * 100) % 100 === 0;
  return new Intl.NumberFormat(locale, { style: 'currency', currency, currencyDisplay: 'narrowSymbol', minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2 }).format(v);
};

/** "Seç: Standart oda, Oda kahvaltı, ₺2.900". */
export function selectRoomName(roomName: string, ratePlanName: string, amount: number, currency: string, t: TFn = trT, locale = 'tr-TR'): string {
  return t('Seç: {room}, {plan}, {price}', { room: roomName, plan: ratePlanName, price: lira(amount, currency, locale) });
}

// same rule as lib/flight-time.ts (this file stays without imports): an instant in UTC is read in Turkish time, else the text is the wall clock
const hhmm = (iso: string) => (/(Z|[+-]00:?00)$/.test(iso)
  ? new Date(iso).toLocaleTimeString('en-GB', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit' })
  : /T(\d{2}:\d{2})/.exec(iso)?.[1] ?? '');

/** "Seç: PC1886, 08:10 - 09:25, ₺1.705". */
export function selectFlightName(flightNumber: string, departureIso: string, arrivalIso: string, amount: number, currency: string, t: TFn = trT, locale = 'tr-TR'): string {
  return t('Seç: {flight}, {departure} - {arrival}, {price}', { flight: flightNumber, departure: hhmm(departureIso), arrival: hhmm(arrivalIso), price: lira(amount, currency, locale) });
}

/** "Favorilere ekle: {otel}" (the visible text of the button is the verb, the hotel follows). */
export function withItemName(verb: string, item: string | null | undefined): string {
  return item ? `${verb}: ${item}` : verb;
}

/** Name of a hotel card link: hotel, place, stars and price. Never the photo credit. */
export function hotelCardName(name: string, town: string, starRating: number | null | undefined, nightlyText: string | null | undefined, nightlyLabel = 'Gecelik', t: TFn = trT): string {
  return [name, town, starRating ? t('{count} yıldızlı', { count: starRating }) : '', nightlyText ? `${t(nightlyLabel)} ${nightlyText}` : ''].filter(Boolean).join(', ');
}
