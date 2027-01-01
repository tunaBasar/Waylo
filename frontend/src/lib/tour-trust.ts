/**
 * TOUR-TRUST-CONTRACT (D135): what a careful buyer of a tour reads. Pure and import-free; twin of
 * mobile/src/features/tours/tourTrust.ts (same names and behaviour).
 */
export type Translate = (text: string, values?: Readonly<Record<string, string | number>>) => string;

/** The agency's compulsory package tour insurance (1618 sayılı Kanun m.12). Dates yyyy-MM-dd. */
export interface TourInsurance { insurer: string; policyNumber: string; validFrom: string; validUntil: string }

/** One price line of a tour item: "2 x 6.900 = 13.800" (kind ADULT, CHILD or SINGLE_ROOM). */
export interface TourPriceLine { kind: 'ADULT' | 'CHILD' | 'SINGLE_ROOM'; quantity: number; unit: number; amount: number }

/** Order item tourSale: what the buyer was shown at the sale (server TourSaleFacts); every field may be absent. */
export interface TourSale {
  insurance?: TourInsurance | null;
  priceLines?: TourPriceLine[] | null;
  /** names of the travellers in single rooms */
  singleRoomGuests?: string[] | null;
  hotel?: string | null;
  vehicle?: string | null;
  /** "Kahvaltı 3, öğle 2, akşam 3" counts over the plan days */
  meals?: { breakfast: number; lunch: number; dinner: number } | null;
  meetingPoint?: string | null;
  roommateRule?: string | null;
  tripPhone?: string | null;
  complaintContact?: string | null;
}

/** Tours without a valid policy stay on sale until this day (server TourRules.INSURANCE_GRACE_UNTIL). */
export const INSURANCE_GRACE_UNTIL = '2027-02-01';

const dmy = (iso: string): string => (/^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : iso);

/** "Zorunlu paket tur sigortası: ÖRNEK Sigorta A.Ş., poliçe no X, 01.01.2027-31.12.2027", null without a policy. */
export function insuranceLine(t: Translate, ins: TourInsurance | null | undefined): string | null {
  if (!ins || !ins.insurer || !ins.policyNumber) return null;
  return t('Zorunlu paket tur sigortası: {insurer}, poliçe no {number}, {from}-{until}', {
    insurer: ins.insurer, number: ins.policyNumber, from: dmy(ins.validFrom), until: dmy(ins.validUntil),
  });
}

/** What the insurance covers, in the words of 1618 m.12 and Seyahat Acentaları Yönetmeliği m.4 (no more). */
export const INSURANCE_SCOPE_TEXT = 'Bu sigorta, acentenin iflası dahil, size taahhüt edilen hizmetlerin verilmemesi veya taahhüt edildiği gibi verilmemesinden doğan sorumluluğu en az tur bedeli kadar karşılar (1618 sayılı Kanun m.12).';

/** TOUR-TRUST-CONTRACT 2: what a buyer asks, every field optional (server TourDtos.BuyerFacts). */
export interface BuyerFacts {
  hotel?: string | null; vehicle?: string | null; roommateRule?: string | null; tripPhone?: string | null; complaintContact?: string | null;
  /** V59: sales close this many hours before the start (2..168). */
  salesCloseHours?: number | null;
}

export const ROOMMATE_RULE_TEXT: Record<string, string> = {
  SINGLE_SUPPLEMENT: 'Yalnız katılan ya da oda arkadaşı turdan vazgeçen katılımcı tek kişilik odada kalır, tek kişilik oda farkı uygulanır.',
  SHARE_SAME_GENDER: 'Yalnız katılan ya da oda arkadaşı turdan vazgeçen katılımcı, acentenin ayarladığı aynı cinsiyetten bir katılımcıyla odasını paylaşır.',
};

/** What always holds when something goes wrong on the way (6502 s. Kanun m.68, m.73). */
export const COMPLAINT_ROUTE_TEXT = 'Çözülmezse Waylo destek sayfasından yazın. Tüketici Hakem Heyeti\'ne veya Tüketici Mahkemesi\'ne de başvurabilirsiniz.';

interface MealDay { breakfast?: boolean | null; lunch?: boolean | null; dinner?: boolean | null }

/** "Yemek: kahvaltı, öğle yemeği" of one day; null when the agency did not tick anything for the day. */
export function dayMealsText(t: Translate, d: MealDay): string | null {
  if (d.breakfast == null && d.lunch == null && d.dinner == null) return null;
  const parts = [d.breakfast ? t('kahvaltı') : '', d.lunch ? t('öğle yemeği') : '', d.dinner ? t('akşam yemeği') : ''].filter(Boolean);
  return parts.length ? t('Yemek: {meals}', { meals: parts.join(', ') }) : t('Yemek dahil değil');
}

/** The meals over the whole tour; null without any tick. */
export function mealCountsText(t: Translate, m: { breakfast: number; lunch: number; dinner: number } | null | undefined): string | null {
  // y7-2 (hog 2): a missing fact is said, never left out
  if (!m) return t('Yemekler: acente belirtmedi.');
  return t('Fiyata dahil yemekler: kahvaltı {b}, öğle yemeği {l}, akşam yemeği {d}', { b: m.breakfast, l: m.lunch, d: m.dinner });
}

export function mealCounts(plan: readonly MealDay[]): { breakfast: number; lunch: number; dinner: number } | null {
  if (!plan.some(d => d.breakfast != null || d.lunch != null || d.dinner != null)) return null;
  return { breakfast: plan.filter(d => d.breakfast).length, lunch: plan.filter(d => d.lunch).length, dinner: plan.filter(d => d.dinner).length };
}

/**
 * The tour page lines of the buyer facts; capacity = the chosen departure's group size. A tour with a night and no hotel
 * says "Konaklama: acente belirtmedi." (y7-2), the other facts only when filled.
 */
export function buyerFactLines(t: Translate, f: BuyerFacts | null | undefined, capacity?: number | null, nights?: number | null): string[] {
  const out: string[] = [];
  if (f?.hotel) out.push(t('Konaklama: {hotel}', { hotel: f.hotel }));
  else if (nights && nights > 0) out.push(t('Konaklama: acente belirtmedi.'));
  if (f?.vehicle) out.push(t('Araç: {vehicle}', { vehicle: f.vehicle }));
  if (capacity) out.push(t('Grup en çok {count} kişi', { count: capacity }));
  if (f?.roommateRule && ROOMMATE_RULE_TEXT[f.roommateRule]) out.push(t(ROOMMATE_RULE_TEXT[f.roommateRule]));
  if (f?.tripPhone) out.push(t('Yolculukta acenteye ulaşın: {phone}', { phone: f.tripPhone }));
  if (f?.complaintContact) out.push(t('Şikayet için acente: {contact}', { contact: f.complaintContact }));
  if (f?.salesCloseHours) out.push(t('Satış kalkıştan {count} saat önce kapanır.', { count: f.salesCloseHours }));
  return out;
}

const money = (n: number, locale: string) => n.toLocaleString(locale, { minimumFractionDigits: 0, maximumFractionDigits: 2 });

/** "Yetişkin 2 x 6.900 TL = 13.800 TL", "Tek kişilik oda 1 x 2.200 TL = 2.200 TL" from the sale's price lines. */
export function priceLineTexts(t: Translate, lines: readonly TourPriceLine[] | null | undefined, locale = 'tr-TR'): string[] {
  const label: Record<string, string> = { ADULT: 'Yetişkin', CHILD: 'Çocuk', SINGLE_ROOM: 'Tek kişilik oda' };
  return (lines ?? []).map(l => t('{label} {quantity} x {unit} TL = {amount} TL', {
    label: t(label[l.kind] ?? l.kind), quantity: l.quantity, unit: money(l.unit, locale), amount: money(l.amount, locale),
  }));
}

/** Order page lines from the sale: price lines, single rooms, hotel, meals, insurance, contacts (meeting point is shown elsewhere). */
export function tourSaleLines(t: Translate, s: TourSale | null | undefined, locale = 'tr-TR'): string[] {
  if (!s) return [];
  const out = priceLineTexts(t, s.priceLines, locale);
  if (s.singleRoomGuests?.length) out.push(t('Tek kişilik odada: {names}', { names: s.singleRoomGuests.join(', ') }));
  if (s.hotel) out.push(t('Konaklama: {hotel}', { hotel: s.hotel }));
  const meals = mealCountsText(t, s.meals);
  if (meals) out.push(meals);
  if (s.vehicle) out.push(t('Araç: {vehicle}', { vehicle: s.vehicle }));
  if (s.roommateRule && ROOMMATE_RULE_TEXT[s.roommateRule]) out.push(t(ROOMMATE_RULE_TEXT[s.roommateRule]));
  const ins = insuranceLine(t, s.insurance);
  if (ins) out.push(ins);
  if (s.tripPhone) out.push(t('Yolculukta acenteye ulaşın: {phone}', { phone: s.tripPhone }));
  if (s.complaintContact) out.push(t('Şikayet için acente: {contact}', { contact: s.complaintContact }));
  return out;
}
