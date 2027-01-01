/**
 * Turkish words for codes the admin screens showed raw (w1-operasyon 01.01.2027: "SUBMIT (PARTNER, ...)", "TOUR ·",
 * "TRAVEL_AGENCY"). Import-free: test/admin-labels.test.mjs loads it alone. An unknown code is still shown as it is,
 * so a new server value is visible rather than hidden.
 */

/** Order item verticals of the admin order list and its filter (OrderItemVertical). */
export const ORDER_VERTICAL_LABEL: Record<string, string> = { HOTEL: 'Otel', CAR: 'Araç', FLIGHT: 'Uçuş', BUS: 'Otobüs', TOUR: 'Tur' };

/** Organization business types (auth-service BusinessType). */
export const BUSINESS_TYPE_TEXT: Record<string, string> = {
  HOTEL: 'Otel', CAR_RENTAL: 'Araç kiralama', BUS: 'Otobüs firması', TRAVEL_AGENCY: 'Seyahat acentesi',
};

/** Decisions of a hotel publication request (HotelPublicationDecision.Type). */
export const PUBLICATION_DECISION_LABEL: Record<string, string> = {
  SUBMIT: 'İncelemeye gönderildi', WITHDRAW: 'Geri çekildi', APPROVE: 'Onaylandı', REJECT: 'Reddedildi', PUBLISH: 'Yayınlandı',
  SUSPEND: 'Askıya alındı', REINSTATE: 'Yeniden açıldı', ARCHIVE: 'Arşivlendi', MIGRATION: 'Eski kayıttan aktarıldı',
};

/** Who made a decision (HotelPublicationDecision.ActorRole, payout actorType). */
export const ACTOR_LABEL: Record<string, string> = { ADMIN: 'Waylo', PARTNER: 'İşletme', SYSTEM: 'Sistem' };

export function labelOf(map: Record<string, string>, code: string | null | undefined): string {
  if (!code) return '';
  return map[code] ?? code;
}
