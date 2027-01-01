/** Per item cancel of HOTEL, CAR and BUS items (ITEM-CANCEL-CONTRACT 2, D105). Pure helpers, no imports. */

export interface CancelableItem { id: string; vertical: string; cancelOutcome?: string | null }

/** Verticals that cancel at once after a quote without a quote id (the DUFFEL flight keeps its own panel). */
export function isSimpleCancelVertical(vertical: string): boolean {
  return vertical === 'HOTEL' || vertical === 'CAR' || vertical === 'BUS' || vertical === 'TOUR';
}

/** Button text that opens the quote. */
export function itemCancelLabel(vertical: string): string {
  if (vertical === 'HOTEL') return 'Bu oteli iptal et';
  if (vertical === 'CAR') return 'Bu aracı iptal et';
  if (vertical === 'TOUR') return 'Bu turu iptal et';
  return 'Bu bileti iptal et';
}

/** Toast after a successful item cancel. */
export function itemCancelToast(vertical: string): string {
  if (vertical === 'HOTEL') return 'Otel iptal edildi';
  if (vertical === 'CAR') return 'Araç iptal edildi';
  if (vertical === 'TOUR') return 'Tur iptal edildi';
  return 'Bilet iptal edildi';
}


type FillT = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const fillT: FillT = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);

export const ITEM_CANCEL_CONFIRM = 'İptali onayla';
export const ITEM_CANCEL_BACK = 'Vazgeç';
export const ITEM_CANCEL_NO_REFUND = 'Bu iptalde iade yapılmaz: iptal koşulu gereği tutar işletmeye ödenir.';

/** Refund line of the confirm block; `amount` is the formatted refund (for example "₺1.250,00"). */
export function itemRefundLine(refundTry: number | null | undefined, amount: string, t: FillT = fillT): string {
  return refundTry != null && refundTry > 0 ? t('İade: {amount}, kartınıza', { amount }) : t(ITEM_CANCEL_NO_REFUND);
}

/** PERSONA-FIXES-CONTRACT 12.11: one payer's part of a split order's refund (from the cancel preview or quote). */
export interface PayerRefund { userId: string; displayName?: string | null; amount: number }

/**
 * Refund line of a split order: "İade: ₺2.000,00. Gamze Ö. (siz) ₺1.000,00, Ahmet D. ₺1.000,00". `fmt` formats an amount,
 * `me` is the viewer's user id. Null without a payer list (single payer order: the caller keeps its own line).
 */
export function payerRefundLine(total: number | null | undefined, payers: PayerRefund[] | null | undefined,
  me: string | null | undefined, fmt: (v: number) => string, t: FillT = fillT): string | null {
  const list = (payers ?? []).filter((p) => p.amount > 0);
  if (list.length === 0 || total == null || !(total > 0)) return null;
  const parts = list.map((p) => `${p.displayName?.trim() || t('Katılımcı')}${me && p.userId === me ? ` ${t('(siz)')}` : ''} ${fmt(p.amount)}`);
  return t('İade: {amount}. {parts}', { amount: fmt(total), parts: parts.join(', ') });
}

export function activeItemCount(items: CancelableItem[] | null | undefined): number {
  return (items ?? []).filter(i => !i.cancelOutcome).length;
}

/** A HOTEL, CAR or BUS item of a CONFIRMED order, for the owner, split not open: with more than one active item, or once another item was cancelled (the last active item then has no whole-order cancel). */
export function canCancelSingleItem(
  orderStatus: string, items: CancelableItem[] | null | undefined, item: CancelableItem, owner: boolean, splitOpen: boolean,
): boolean {
  return owner && !splitOpen && orderStatus === 'CONFIRMED' && isSimpleCancelVertical(item.vertical)
    && !item.cancelOutcome && (activeItemCount(items) > 1 || (items ?? []).some(i => !!i.cancelOutcome));
}

/** Prefix of the outcome line of an item cancelled on its own inside a still confirmed order. */
export function cancelledItemPrefix(orderStatus: string, outcome: string | null | undefined, t: FillT = fillT): string {
  return orderStatus === 'CONFIRMED' && outcome ? `${t('İptal edildi.')} ` : '';
}

/**
 * y4 (D146 split rooms): a hotel booked as one item per room. The room's number among the rooms of the same stay and its
 * lead guest (only when the rooms have different lead guests, so no room is named after the account holder by mistake).
 * Null for a single hotel item.
 */
export function splitRoomOf(items: { id: string; vertical: string; hotelId?: string | null; checkIn?: string | null;
  guestFirstName?: string | null; guestLastName?: string | null }[] | null | undefined, item: { id: string }): { number: number; guest: string | null } | null {
  const me = (items ?? []).find(i => i.id === item.id);
  if (!me || me.vertical !== 'HOTEL') return null;
  const rooms = (items ?? []).filter(i => i.vertical === 'HOTEL' && (i.hotelId ?? '') === (me.hotelId ?? '') && (i.checkIn ?? '') === (me.checkIn ?? ''));
  if (rooms.length < 2) return null;
  const name = (i: typeof me) => [i.guestFirstName, i.guestLastName].map(x => (x ?? '').trim()).filter(Boolean).join(' ');
  const distinct = new Set(rooms.map(name)).size === rooms.length;
  return { number: rooms.indexOf(me) + 1, guest: distinct && name(me) ? name(me) : null };
}

/** y4: button, confirm and toast of one room: "Odayı iptal et: 2. oda, Mehmet Yılmaz". */
export function roomCancelTexts(room: { number: number; guest: string | null }, t: FillT = fillT): { label: string; confirm: string; toast: string } {
  const which = room.guest ? t('{n}. oda, {guest}', { n: room.number, guest: room.guest }) : t('{n}. oda', { n: room.number });
  return { label: `${t('Odayı iptal et')}: ${which}`, confirm: `${t('İptali onayla')}: ${which}`, toast: `${t('Oda iptal edildi')}: ${which}` };
}
