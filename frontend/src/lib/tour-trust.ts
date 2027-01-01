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
