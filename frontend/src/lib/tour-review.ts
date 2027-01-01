/**
 * Admin tour review (w1-operasyon 01.01.2027): everything the customer reads and the agency is held to, as plain lines.
 * A field the agency left empty says so ("Girilmemiş"), so the reviewer can tell an empty field from a missing screen part.
 * No imports besides types: test/tour-review.test.mjs loads this file on its own.
 */
import type { AgencyDocument, ManagedTour, TourDeparture } from './tours';

export interface ReviewFact { label: string; value: string; missing?: boolean }

export const NOT_ENTERED = 'Girilmemiş';
/** Paket Tur Sözleşmeleri Yönetmeliği m.16, same default as the server (TourService.MAX_FREE_CANCEL_DAYS). */
const DEFAULT_FREE_CANCEL_DAYS = 30;

function money(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '';
  return `${n.toLocaleString('tr-TR', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} TL`;
}

function day(iso: string | null | undefined): string {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return y && m && d ? `${d}.${m}.${y}` : '';
}

function fact(label: string, value: string | null | undefined): ReviewFact {
  const v = (value ?? '').trim();
  return v ? { label, value: v } : { label, value: NOT_ENTERED, missing: true };
}

/** yyyy-MM-dd minus n days (calendar dates, no time zone). */
export function minusDays(iso: string, n: number): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d - n));
  return t.toISOString().slice(0, 10);
}

export function freeCancelDaysOf(t: Pick<ManagedTour, 'freeCancelDays'>): number {
  const d = t.freeCancelDays;
  return d == null || d < 1 || d > DEFAULT_FREE_CANCEL_DAYS ? DEFAULT_FREE_CANCEL_DAYS : d;
}

/** Prices, ages, meeting point, cancellation: the lines of the tour page and the contract. */
export function tourSaleFacts(t: ManagedTour): ReviewFact[] {
  const childPrice = t.priceChild == null ? null
    : `${money(t.priceChild)}${t.childMaxAge != null ? `, ${t.childMaxAge} yaş ve altı` : ', yaş sınırı girilmemiş'}`;
  const ages = t.minAge == null && t.maxAge == null ? null
    : t.minAge != null && t.maxAge != null ? `${t.minAge} ile ${t.maxAge} yaş arası`
      : t.minAge != null ? `En az ${t.minAge} yaş` : `En çok ${t.maxAge} yaş`;
  const cancel = t.freeCancelDays == null
    ? `${NOT_ENTERED}, yasal en az süre uygulanır: hareketten ${DEFAULT_FREE_CANCEL_DAYS} gün öncesine kadar ücretsiz iptal`
    : `Hareketten ${freeCancelDaysOf(t)} gün öncesine kadar ücretsiz iptal, sonrasında iade yok`;
  return [
    fact('Yetişkin fiyatı', money(t.priceAdult)),
    fact('Çocuk fiyatı', childPrice),
    fact('Tek kişilik oda farkı', money(t.singleSupplement)),
    fact('Yaş sınırı', ages),
    fact('Kalkış yeri', t.departureCity),
    fact('Buluşma noktası', t.meetingPoint),
    fact('Rehberlik dilleri', t.languages),
    fact('Erişilebilirlik', t.accessibilityNote),
    { label: 'İptal koşulu', value: cancel, missing: t.freeCancelDays == null },
    // TOUR-TRUST-CONTRACT 2: optional buyer facts as the customer reads them
    fact('Konaklama', t.facts?.hotel ?? null),
    fact('Yemekler', mealsReview(t.plan)),
    fact('Araç', t.facts?.vehicle ?? null),
    fact('Oda arkadaşı kuralı', t.facts?.roommateRule ? ROOMMATE_REVIEW[t.facts.roommateRule] ?? t.facts.roommateRule : null),
    fact('Yolculukta telefon', t.facts?.tripPhone ?? null),
    fact('Şikayet için', t.facts?.complaintContact ?? null),
    fact('Satış kapanışı', `kalkıştan ${t.facts?.salesCloseHours ?? 24} saat önce`),
  ];
}

const ROOMMATE_REVIEW: Record<string, string> = {
  SINGLE_SUPPLEMENT: 'Yalnız gelen tek kişilik odada kalır, fark uygulanır', SHARE_SAME_GENDER: 'Aynı cinsiyetten bir katılımcıyla oda paylaşır',
};

/** Ticked meals over the plan (same count as tour-trust mealCounts), null when no day has a tick. */
function mealsReview(plan: ManagedTour['plan']): string | null {
  if (!plan.some(d => d.breakfast != null || d.lunch != null || d.dinner != null)) return null;
  const n = (k: 'breakfast' | 'lunch' | 'dinner') => plan.filter(d => d[k]).length;
  return `kahvaltı ${n('breakfast')}, öğle ${n('lunch')}, akşam ${n('dinner')} (${plan.length} gün)`;
}

export interface DepartureReviewRow {
  id: string; when: string; capacity: string; adult: string; child: string; single: string;
  minimum: string; freeCancelUntil: string; state: DepartureTourState;
}
type DepartureTourState = TourDeparture['state'];

/**
 * One departure as sold: the departure's own price wins over the tour price (TourService.departurePrice). The minimum
 * has no decision day on the server: the departure becomes certain by itself when the paid places reach it, until then
 * the agency may cancel with a full refund. The line says exactly that.
 */
export function departureReviewRows(t: ManagedTour): DepartureReviewRow[] {
  const days = freeCancelDaysOf(t);
  return [...t.departures].sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`)).map(d => {
    const adult = d.priceAdult ?? t.priceAdult;
    const child = d.priceChild ?? t.priceChild;
    return {
      id: d.id,
      when: `${day(d.date)} ${d.time.slice(0, 5)}`,
      capacity: `${d.capacity} kişi, ${d.sold} satıldı`,
      adult: money(adult),
      child: child == null ? '-' : `${money(child)}${t.childMaxAge != null ? ` (${t.childMaxAge} yaş ve altı)` : ''}`,
      single: t.singleSupplement == null ? '-' : money(t.singleSupplement),
      minimum: d.minPeople == null ? 'Yok, kalkış satıştan bağımsız'
        : `En az ${d.minPeople} kişi. Bu sayıda ödenmiş yer olunca kendiliğinden kesinleşir, ayrı bir karar günü yok; ulaşılmazsa acente iptal eder ve tutarın tamamı iade edilir`,
      freeCancelUntil: day(minusDays(d.date, days)),
      state: d.state,
    };
  });
}

const DOC_LABEL: Record<AgencyDocument['type'], string> = { TURSAB_CERTIFICATE: 'TÜRSAB belgesi', TAX_CERTIFICATE: 'Vergi levhası', PACKAGE_TOUR_INSURANCE: 'Zorunlu paket tur sigortası' };
const DOC_STATUS: Record<AgencyDocument['status'], string> = { PENDING: 'İncelemede', APPROVED: 'Onaylı', REJECTED: 'Reddedildi' };

/**
 * TÜRSAB number and the state of the agency's documents. The number counts only from an APPROVED, unexpired TÜRSAB
 * certificate, like TourService.validTursab; without it the tour cannot be published.
 */
export function agencyReviewFacts(docs: AgencyDocument[], organizationId: string, today: string): {
  tursab: ReviewFact; documents: ReviewFact[]; insurance: ReviewFact;
} {
  const own = docs.filter(d => d.organizationId === organizationId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const valid = own.find(d => d.type === 'TURSAB_CERTIFICATE' && d.status === 'APPROVED' && (!d.validUntil || d.validUntil >= today));
  const tursab: ReviewFact = valid
    ? { label: 'TÜRSAB no', value: `${valid.documentNumber}${valid.validUntil ? `, ${day(valid.validUntil)} tarihine kadar geçerli` : ''}` }
    : { label: 'TÜRSAB no', value: 'Onaylı ve geçerli TÜRSAB belgesi yok, tur yayınlanamaz', missing: true };
  // TOUR-TRUST-CONTRACT 1: the policy must be approved and cover today (server TourService.validInsurance)
  const policy = own.find(d => d.type === 'PACKAGE_TOUR_INSURANCE' && d.status === 'APPROVED' && !!d.validFrom && d.validFrom <= today
    && !!d.validUntil && d.validUntil >= today);
  const insurance: ReviewFact = policy
    ? { label: 'Sigorta', value: `${policy.insurer ?? ''}, poliçe ${policy.documentNumber}, ${day(policy.validFrom!)}-${day(policy.validUntil!)}` }
    : { label: 'Sigorta', value: 'Onaylı ve geçerli zorunlu paket tur sigortası yok, tur yayınlanamaz', missing: true };
  const documents = own.map(d => {
    const expired = d.status === 'APPROVED' && d.validUntil != null && d.validUntil < today;
    const state = expired ? `Süresi doldu (${day(d.validUntil)})` : DOC_STATUS[d.status];
    const reason = d.status === 'REJECTED' && d.rejectReason ? `, gerekçe: ${d.rejectReason}` : '';
    return { label: DOC_LABEL[d.type], value: `${d.documentNumber}: ${state}${reason}`, missing: d.status !== 'APPROVED' || expired };
  });
  return { tursab, insurance, documents: documents.length ? documents : [{ label: 'Belgeler', value: 'Acente henüz belge yüklemedi', missing: true }] };
}
