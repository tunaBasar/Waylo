/**
 * D143 pets (notes/feedback/2027-01-01/z7-kopekli.md). The hotel states kilos, animals, a fee per night paid at the
 * hotel (never part of our price) and rooms; an empty field says "Kuralı otele sorun". Bus and car companies have one
 * text, shown before buying, nothing when empty. A guide dog is not a pet (law, no fee) and none of this applies to it.
 * Twin: mobile/src/features/pets/petRules.ts (generated from this file); the API calls are in ./pet-rules-api.ts.
 */
type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: TFn = (text, values) => text.replace(/\{(\w+)\}/g, (m, k: string) => (values && k in values ? String(values[k]) : m));

export interface HotelPetRule { maxKg: number | null; kinds: string | null; feePerNight: number | null; rooms: string | null; updatedAt?: string | null }

/** Sentence the special request gets from "Kuralı otele sorun" and the quick choice. */
export const PET_REQUEST_SENTENCE = 'Evcil hayvanla geliyorum: tür, kilo.';
export const ASK_HOTEL = 'Kuralı otele sorun';

const money = (n: number) => new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 }).format(n);

/** Lines of the rule that the hotel stated, in a fixed order. Empty when it stated nothing. */
export function hotelPetLines(r: HotelPetRule | null | undefined, t: TFn = trT): string[] {
  if (!r) return [];
  if (petsRefused(r)) return [t('Evcil hayvan kabul edilmez.')];
  const out: string[] = [];
  if (r.kinds) out.push(t('Kabul edilen: {kinds}', { kinds: r.kinds }));
  if (r.maxKg != null) out.push(t('En fazla {kg} kg', { kg: r.maxKg }));
  if (r.feePerNight != null) out.push(r.feePerNight === 0 ? t('Evcil hayvan için ücret alınmaz.')
    : t('Gecelik ₺{amount}, otelde ödenir, otelin fiyatına dahil değildir.', { amount: money(r.feePerNight) }));
  if (r.rooms) out.push(t('Odalar: {rooms}', { rooms: r.rooms }));
  return out;
}

/** The hotel said no: animals "Yok" (the partner form hint says so). A guide dog is still always accepted. */
export function petsRefused(r: HotelPetRule | null | undefined): boolean {
  return !!r?.kinds && /^yok\b/i.test(r.kinds.trim());
}

/** True when a field the guest needs (kilos, animals, fee) is missing: then "Kuralı otele sorun" is shown. */
export function petRuleIncomplete(r: HotelPetRule | null | undefined): boolean {
  return !r || (!petsRefused(r) && (r.maxKg == null || !r.kinds || r.feePerNight == null));
}

/** Appends the pet sentence once to a special request text. */
export function withPetSentence(text: string, t: TFn = trT): string {
  const s = t(PET_REQUEST_SENTENCE);
  if (text.includes(s)) return text;
  return text.trim() ? `${text.trim()} ${s}` : s;
}

/** Bus or car company: the stated text or null (nothing invented). */
export function companyPetLine(rule: string | null | undefined, t: TFn = trT): string {
  const r = rule?.trim();
  // z7 second walk: an empty rule says so, "nothing" read as "not allowed"
  return r ? t('Evcil hayvan kuralı: {rule}', { rule: r }) : t(COMPANY_PET_UNSTATED);
}

export const COMPANY_PET_UNSTATED = 'Evcil hayvan: Firma belirtmedi, özel istekle sorun.';
/** z7: the fee is never in our total; shown in the offer, on the order and under a pet request. */
export const PET_FEE_NOTE = 'Evcil hayvan ücreti varsa otelde ödenir, ödediğiniz tutara dahil değildir.';
/**
 * z7: what the guest pays at the hotel, next to our total. Fee stated: per night; free: null (the rule line says it);
 * not stated: says so. `total` is the formatted amount ("₺5.400"), null leaves the total out.
 */
export function petFeeNote(r: HotelPetRule | null | undefined, total: string | null, t: TFn = trT): string | null {
  // o3: the nightly fee is said once (in the rule lines); this note only adds the total, or says the fee is unknown
  if (r && petsRefused(r)) return null;
  const fee = r?.feePerNight;
  if (fee === 0) return null;
  if (fee != null) return total ? t('Bu ücret {total} toplamına dahil değildir.', { total }) : null;
  return total
    ? t('Evcil hayvan ücretini otel belirtmedi. Ücret varsa otelde ödenir, {total} toplamına dahil değildir.', { total })
    : t('Evcil hayvan ücretini otel belirtmedi. Ücret varsa otelde ödenir, otelin fiyatına dahil değildir.');
}

/** o3: second line under the offer total when the guest comes with a pet and the fee is stated; never charged by us. */
export function petAtHotelLine(r: HotelPetRule | null | undefined, nights: number, t: TFn = trT): string | null {
  const fee = r?.feePerNight;
  if (!r || petsRefused(r) || fee == null || fee <= 0 || nights < 1) return null;
  return t('Otelde ödenecek: evcil hayvan ₺{fee} x {nights} gece', { fee: money(fee), nights });
}

/**
 * z7: "Kuralı otele sorun" on the hotel page: the next offer of this hotel opens with the pet sentence in the special
 * request. Kept in memory for the session only (no storage, no personal data).
 */
let pendingPetHotel: string | null = null;
export function askPetLater(hotelId: string): void { pendingPetHotel = hotelId; }
/** True once for the offer of that hotel, then forgotten. */
export function takePetAsk(hotelId: string | null | undefined): boolean {
  if (!hotelId || pendingPetHotel !== hotelId) return false;
  pendingPetHotel = null;
  return true;
}

/**
 * z7: a request waiting for the company. No invented answer time: what happens without an answer, the free
 * cancellation date only when it is still ahead, and where to write.
 */
/** z5: the deadline is an instant; 00:00 Istanbul means the day before is the last day (as orderPolicyText). */
function freeUntilSentence(until: Date, t: TFn): string {
  const p2 = (n: number) => String(n).padStart(2, '0');
  const at = (ms: number) => { const d = new Date(ms + 3 * 3_600_000); return { day: `${p2(d.getUTCDate())}.${p2(d.getUTCMonth() + 1)}.${d.getUTCFullYear()}`, hm: `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}` }; };
  const x = at(until.getTime());
  return x.hm === '00:00'
    ? t('{date} gün sonuna kadar ücretsiz iptal edebilirsiniz.', { date: at(until.getTime() - 60000).day })
    : t('{time} saatine kadar ücretsiz iptal edebilirsiniz.', { time: `${x.day} ${x.hm}` });
}

export function noAnswerText(freeCancellationUntil: string | null | undefined, t: TFn = trT, now: Date = new Date()): string {
  const base = t('Firma cevap vermezse isteğiniz garanti değildir.');
  const until = freeCancellationUntil ? new Date(freeCancellationUntil) : null;
  const free = until && !Number.isNaN(until.getTime()) && until.getTime() > now.getTime() ? ` ${freeUntilSentence(until, t)}` : '';
  return `${base}${free} ${t('Sorunuz için siparişte "Destek talebi aç" ile bize yazın.')}`;
}

/** z7: on the hotel page there is no request field, so the plain "ask" says where to ask. */
export const ASK_HOTEL_HINT = 'Kuralı otele sorun: teklifte özel isteğe "Evcil hayvanla geliyorum" ekleyin.';
/** True when a special request text mentions a pet (the quick choice sentence or the word). */
export function mentionsPet(text: string | null | undefined): boolean {
  return /evcil hayvan|köpek|kedi/i.test(text ?? '') && !/^\s*rehber köpekle geliyorum\.?\s*$/i.test(text ?? '');
}

