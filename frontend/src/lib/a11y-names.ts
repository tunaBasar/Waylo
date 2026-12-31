/** Pure helpers for accessible names of repeated buttons and cards (PERSONA-FIXES-CONTRACT 3.4). The visible text comes first. */

/** Whole amounts without kuruş ("₺2.900"), otherwise always two decimals ("₺2.470,80", never "₺2.470,8"). */
const lira = (v: number, currency: string) => {
  const whole = Math.round(v * 100) % 100 === 0;
  return new Intl.NumberFormat('tr-TR', { style: 'currency', currency, minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2 }).format(v);
};

/** "Seç: Standart oda, Oda kahvaltı, ₺2.900". */
export function selectRoomName(roomName: string, ratePlanName: string, amount: number, currency: string): string {
  return `Seç: ${roomName}, ${ratePlanName}, ${lira(amount, currency)}`;
}

const hhmm = (iso: string) => new Date(iso).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });

/** "Seç: PC1886, 08:10 - 09:25, ₺1.705". */
export function selectFlightName(flightNumber: string, departureIso: string, arrivalIso: string, amount: number, currency: string): string {
  return `Seç: ${flightNumber}, ${hhmm(departureIso)} - ${hhmm(arrivalIso)}, ${lira(amount, currency)}`;
}

/** "Favorilere ekle: {otel}" (the visible text of the button is the verb, the hotel follows). */
export function withItemName(verb: string, item: string | null | undefined): string {
  return item ? `${verb}: ${item}` : verb;
}

/** Name of a hotel card link: hotel, place, stars and price. Never the photo credit. */
export function hotelCardName(name: string, town: string, starRating: number | null | undefined, nightlyText: string | null | undefined, nightlyLabel = 'Gecelik'): string {
  return [name, town, starRating ? `${starRating} yıldızlı` : '', nightlyText ? `${nightlyLabel} ${nightlyText}` : ''].filter(Boolean).join(', ');
}
