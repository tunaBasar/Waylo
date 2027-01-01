// TRIP-BUDGET-CONTRACT (D141): "my dates, my budget, no matter where". Pure helpers, twin of mobile/src/features/plan/tripIdeas.ts.

type TFn = (key: string, vars?: Record<string, string | number>) => string;

export interface TripWay {
  mode: 'BUS' | 'FLIGHT'; total: number; outCompany: string | null;
  outDeparture: string | null; outArrival: string | null; backDeparture: string | null; arrivesLate: boolean;
}
export interface TripStay { hotelId: string; hotelName: string; stars: number | null; nights: number; total: number }
export type TripKnown = 'STAY_AND_BUS' | 'STAY_AND_FLIGHT' | 'STAY_ONLY' | 'STAY_AT_HOME';
export interface TripIdea {
  city: string; stay: TripStay; bus: TripWay | null; flight: TripWay | null; known: TripKnown;
  sum: number | null; fitsBudget: boolean; origin: boolean;
}
export interface TripIdeasAnswer { items: TripIdea[]; missing: ('BUS' | 'FLIGHT')[]; pricedAt: string }

export interface TripIdeasInput {
  origin: string; checkIn: string; checkOut: string; adults: number;
  childAges: number[]; infantAges: number[]; budget: number | null;
}

export const TRIP_MAX_NIGHTS = 30;
export const TRIP_MAX_AHEAD_DAYS = 330;

const dayMs = 86_400_000;
const isoDay = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));

/** The field error of the inputs (Turkish key for t()), or null when the request may be sent. */
export function tripIdeasError(p: TripIdeasInput, today: string): string | null {
  if (!p.origin.trim()) return 'Nereden yola çıkacağınızı seçin.';
  if (!p.checkIn || !p.checkOut) return 'Giriş ve çıkış tarihini seçin.';
  const ahead = (isoDay(p.checkIn) - isoDay(today)) / dayMs;
  if (ahead < 0 || ahead > TRIP_MAX_AHEAD_DAYS) return 'Giriş tarihi bugünden en fazla 330 gün sonra olabilir.';
  const nights = (isoDay(p.checkOut) - isoDay(p.checkIn)) / dayMs;
  if (nights < 1 || nights > TRIP_MAX_NIGHTS) return 'Konaklama 1 ile 30 gece arasında olabilir.';
  return null;
}

/** Query of GET /api/trip-ideas: children and infants both go as childrenAges (the server splits them). */
export function tripIdeasQuery(p: TripIdeasInput): string {
  const q = new URLSearchParams({ origin: p.origin.trim(), checkIn: p.checkIn, checkOut: p.checkOut, adults: String(p.adults) });
  for (const a of [...p.childAges, ...p.infantAges]) q.append('childrenAges', String(a));
  if (p.budget && p.budget > 0) q.set('budget', String(Math.round(p.budget)));
  return q.toString();
}

export function tl(n: number, locale = 'tr-TR'): string {
  const digits = n.toLocaleString(locale, { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  return locale.startsWith('tr') ? `${digits} TL` : `₺${digits}`;
}

const way = (w: TripWay) => w.mode;
const MONTHS_TR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];

/** "9 Şubat 06.10" from a local ISO date-time (Istanbul), as the contract writes a late arrival. */
export function arrivalText(local: string): string {
  const m = +local.slice(5, 7);
  return `${+local.slice(8, 10)} ${MONTHS_TR[m - 1]} ${local.slice(11, 13)}.${local.slice(14, 16)}`;
}

/**
 * The lines of one city (contract section 2): the main line with "=" only when every part is known, a second line for
 * the other way of travel, and a late-arrival note. `lang` picks the number format.
 */
export function ideaLines(i: TripIdea, t: TFn, lang: 'tr' | 'en' = 'tr'): { main: string; other: string | null; late: string | null } {
  const loc = lang === 'tr' ? 'tr-TR' : 'en-GB';
  const stay = t('otel {count} gece {price}', { count: i.stay.nights, price: tl(i.stay.total, loc) });
  if (i.known === 'STAY_AT_HOME') return { main: t('{city}: {stay}, yol gerekmez.', { city: i.city, stay }), other: null, late: null };
  if (i.known === 'STAY_ONLY' || i.sum == null) {
    return { main: t('{city}: {stay}, yol hariç. Uçuşlara bakın.', { city: i.city, stay }), other: null, late: null };
  }
  const chosen = i.known === 'STAY_AND_BUS' ? i.bus! : i.flight!;
  const other = chosen.mode === 'BUS' ? i.flight : i.bus;
  const wayText = way(chosen) === 'BUS'
    ? t('otobüs gidiş dönüş {price}', { price: tl(chosen.total, loc) })
    : t('uçak gidiş dönüş {price}', { price: tl(chosen.total, loc) });
  return {
    main: `${i.city}: ${stay} + ${wayText} = ${tl(i.sum, loc)}`,
    other: other ? (other.mode === 'BUS' ? t('otobüsle {price}', { price: tl(i.stay.total + other.total, loc) })
      : t('uçakla {price}', { price: tl(i.stay.total + other.total, loc) })) : null,
    late: chosen.arrivesLate && chosen.outArrival ? t('varış {when}: ilk gece otelde kalmazsınız.', { when: arrivalText(chosen.outArrival) }) : null,
  };
}

/** The honest note for a part that did not answer (contract section 5). */
export function missingText(missing: TripIdeasAnswer['missing'], t: TFn): string[] {
  return missing.map(m => m === 'BUS'
    ? t('Otobüs fiyatları şu an alınamadı, toplamlar otobüssüz gösteriliyor.')
    : t('Uçuş fiyatları şu an alınamadı, toplamlar uçaksız gösteriliyor.'));
}

/** The plan a line opens: hotel, exact dates, party and the chosen transport; the bus origin is filled too. */
export interface TripPlanStart {
  city: string; adults: number; from: string; hotel: { id: string; name: string; city: string }; checkIn: string; checkOut: string;
  transport?: 'BUS' | 'FLIGHT' | 'SELF'; origin?: { mode: 'BUS'; value: string; text: string }; childAges?: number[]; infantAges?: number[];
  /** z4: the total budget of the question travels with the plan (cart and Bütçe tab compare it) */
  budget?: number;
}

export function planFromIdea(i: TripIdea, p: TripIdeasInput): TripPlanStart {
  const mode = i.known === 'STAY_AND_BUS' ? 'BUS' : i.known === 'STAY_AND_FLIGHT' ? 'FLIGHT' : null;
  return {
    city: i.city,
    adults: p.adults,
    from: p.checkIn,
    hotel: { id: i.stay.hotelId, name: i.stay.hotelName, city: i.city },
    checkIn: p.checkIn,
    checkOut: p.checkOut,
    ...(i.known === 'STAY_AT_HOME' ? { transport: 'SELF' as const } : mode ? { transport: mode } : {}),
    ...(mode === 'BUS' ? { origin: { mode: 'BUS' as const, value: p.origin.trim(), text: p.origin.trim() } } : {}),
    ...(p.childAges.length ? { childAges: p.childAges } : {}),
    ...(p.infantAges.length ? { infantAges: p.infantAges } : {}),
    ...(p.budget ? { budget: p.budget } : {}),
  };
}

export const tripPlanPath = (i: TripIdea) => `/plan/hotel/${encodeURIComponent(i.stay.hotelId)}`;
