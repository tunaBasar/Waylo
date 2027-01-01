/**
 * D129 special requests (docs/contracts/SPECIAL-REQUESTS-CONTRACT.md). Pure helpers first (twin of the app's
 * features/specialRequests/specialRequests.ts, same names and behaviour), the API calls at the bottom.
 */
import { api } from './api';

type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: TFn = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);

export type SpecialVertical = 'HOTEL' | 'CAR' | 'BUS' | 'TOUR';
export const SPECIAL_REQUEST_MAX = 500;
export const SPECIAL_NOTE_MAX = 200;

/** What the customer entered for one booking line; kept in the cart line or the form, sent after the order exists. */
export interface SpecialDraft {
  text: string;
  /** HOTEL: further guest names, one list per room (room 1 without the lead guest) */
  guestNames?: string[][];
  /** cart line of a HOTEL only: further names per room (room 1 without the lead guest), client only, never sent */
  slots?: number[];
}

export interface SpecialRequestView {
  orderItemId: string;
  orderId: string;
  fulfillmentRef?: string | null;
  vertical: SpecialVertical;
  description?: string | null;
  startsAt?: string | null;
  text: string | null;
  guestNames: string[][] | null;
  status: 'OPEN' | 'ACCEPTED' | 'DECLINED' | null;
  answerNote: string | null;
  answeredAt: string | null;
  /** contract 4.1: last change of the guest names after payment */
  namesChangedAt?: string | null;
  /** 1c: "Engelli yolcu: koltuk 5" of a bus item (server text, Turkish) */
  assistance?: string | null;
}

export interface QuickChoice { key: string; label: string; sentence: string }

/** Contract 2: neutral sentences; {saat} is the late arrival hour. */
export const QUICK_CHOICES: Record<SpecialVertical, QuickChoice[]> = {
  HOTEL: [
    { key: 'baby-cot', label: 'Bebek yatağı', sentence: 'Bebek yatağı rica ediyoruz.' },
    { key: 'late', label: 'Geç giriş', sentence: 'Geç giriş yapacağız, tahmini saat {saat}.' },
    { key: 'adjacent', label: 'Yan yana odalar', sentence: 'Odaların yan yana olmasını rica ediyoruz.' },
    { key: 'quiet', label: 'Sessiz oda', sentence: 'Sessiz bir oda rica ediyoruz.' },
    { key: 'wheelchair', label: 'Tekerlekli sandalyeye uygun oda', sentence: 'Tekerlekli sandalyeye uygun oda rica ediyoruz.' },
    { key: 'guide-dog', label: 'Rehber köpekle geliyorum', sentence: 'Rehber köpekle geliyorum.' },
    // D143: a pet is not a guide dog; the hotel answers with its rule
    { key: 'pet', label: 'Evcil hayvanla geliyorum', sentence: 'Evcil hayvanla geliyorum: tür, kilo.' },
  ],
  CAR: [
    { key: 'baby-seat', label: 'Bebek koltuğu', sentence: 'Bebek koltuğu rica ediyoruz.' },
    { key: 'child-seat', label: 'Çocuk koltuğu', sentence: 'Çocuk koltuğu rica ediyoruz.' },
    { key: 'extra-driver', label: 'Ek sürücü', sentence: 'Ek sürücü eklemek istiyoruz.' },
    { key: 'late', label: 'Geç saatte teslim', sentence: 'Aracı geç saatte teslim alacağız.' },
    { key: 'pet', label: 'Evcil hayvanla geliyorum', sentence: 'Evcil hayvanla geliyorum: tür, kilo.' },
  ],
  BUS: [
    { key: 'front', label: 'Ön sıra', sentence: 'Ön sıralarda yer rica ediyorum.' },
    { key: 'boarding-help', label: 'Biniş sırasında yardım', sentence: 'Biniş sırasında yardım rica ediyorum.' },
    { key: 'guide-dog', label: 'Rehber köpekle geliyorum', sentence: 'Rehber köpekle geliyorum.' },
    { key: 'wheelchair', label: 'Tekerlekli sandalye', sentence: 'Tekerlekli sandalye kullanıyorum.' },
    { key: 'pet', label: 'Evcil hayvanla geliyorum', sentence: 'Evcil hayvanla geliyorum: tür, kilo.' },
  ],
  TOUR: [
    { key: 'vegetarian', label: 'Vejetaryen yemek', sentence: 'Vejetaryen yemek rica ediyoruz.' },
    { key: 'walking', label: 'Yavaş yürüyorum', sentence: 'Yavaş yürüyorum, molalar rica ediyorum.' },
    { key: 'wheelchair', label: 'Tekerlekli sandalye', sentence: 'Tekerlekli sandalye kullanıyorum.' },
    { key: 'guide-dog', label: 'Rehber köpekle geliyorum', sentence: 'Rehber köpekle geliyorum.' },
  ],
};

export const LATE_HOURS = ['18:00', '19:00', '20:00', '21:00', '22:00', '23:00', '00:00', '01:00', '02:00', '03:00'];

export const SPECIAL_REQUEST_LABEL = 'Özel istek (isteğe bağlı)';
export const SPECIAL_REQUEST_NOTICE = 'İsteğiniz firmaya iletilir, garanti değildir. Ücretli ise firma size önceden söyler.';
export const SPECIAL_REQUEST_HEALTH_HINT = 'Sağlık bilgisi yazmanız gerekmez.';
export const OTHER_GUESTS_LABEL = 'Diğer misafirler, isteğe bağlı';
export const OTHER_GUESTS_HINT = 'Yalnız ad ve soyad. Kimlik bilgilerini otel girişte alır.';
export const WAITING_BADGE = 'İstek yanıt bekliyor';
/** Contract 2: flights have no field; what a passenger with a need really has to do. */
export const FLIGHT_NEED_TEXT = 'Özel bir ihtiyacınız varsa (yardım, tekerlekli sandalye, rehber köpek) rezervasyon kodunuzla havayoluna doğrudan bildirin, mümkün olduğunca erken ve en geç uçuştan 48 saat önce.';

/** The quick choice's sentence in the reader's language; the late hotel arrival gets the hour. */
export function choiceSentence(choice: QuickChoice, hour: string | null, t: TFn = trT): string {
  return t(choice.sentence, { saat: hour ?? '22:00' });
}

/** Appends a sentence once (never twice), separated by a space, never over the limit. */
export function appendSentence(text: string, sentence: string): string {
  const cur = text.trim();
  if (cur.includes(sentence)) return text;
  const next = cur ? `${cur} ${sentence}` : sentence;
  return next.length > SPECIAL_REQUEST_MAX ? text : next;
}

const LINK = /(https?|:\/\/|www\.|\b[\p{L}\d-]+\.(com|net|org|info|biz|io|co|me|tr|ru|xyz|app|link|ly|to|site|online|shop)\b)/iu;
const NAME = /^[\p{L}][\p{L} .'’-]{1,99}$/u;

/** Same rules as the server (contract 5); the message in the reader's language, null when fine. */
export function specialTextProblem(text: string, max: number = SPECIAL_REQUEST_MAX, t: TFn = trT): string | null {
  const s = text.trim();
  if (!s) return null;
  if (s.length > max) return t('En fazla {max} karakter yazabilirsiniz.', { max });
  if (/[<>]/.test(s)) return t('Lütfen < ve > işaretlerini kullanmayın.');
  if (LINK.test(s)) return t('Lütfen bağlantı veya web adresi yazmayın.');
  return null;
}

export function guestNameProblem(name: string, t: TFn = trT): string | null {
  const s = name.trim().replace(/\s+/g, ' ');
  if (!s) return null;
  return NAME.test(s) ? null : t('Ad yalnız harf, boşluk, nokta, tire ve kesme işareti içerebilir.');
}

/** How many further names a stay can carry: the party minus the lead guest. */
export function otherGuestSlots(adults: number, children: number): number {
  return Math.max(0, Math.min(19, (adults || 0) + (children || 0) - 1));
}

type RoomParty = { adults: number; children?: number | null; childrenAges?: readonly number[] | null };

/**
 * Per room the most further names (contract 4): room 1 its party minus the lead guest, the others their whole party.
 * Without the room split one room with the stay's party (same rule as the server).
 */
export function roomSlots(rooms: readonly RoomParty[] | null | undefined, adults: number, children: number): number[] {
  if (!rooms || rooms.length === 0) return [otherGuestSlots(adults, children)];
  return rooms.map((r, k) => Math.max(0, (r.adults || 0) + (r.childrenAges ? r.childrenAges.length : (r.children ?? 0)) - (k === 0 ? 1 : 0)));
}

/** "Ayşe Yılmaz, Can Yılmaz" for one room, "1. oda: Ayşe Yılmaz; 2. oda: Ali Veli" for more (the server's namesLine). */
export function roomNamesLine(lead: string | null | undefined, names: string[][] | null | undefined, t: TFn = trT): string | null {
  const n = Math.max(1, names?.length ?? 0);
  const all = Array.from({ length: n }, (_, k) => [...(k === 0 && lead?.trim() ? [lead.trim()] : []), ...((names?.[k] ?? []).filter(Boolean))]);
  if (all.every(r => r.length === 0)) return null;
  if (all.length === 1) return all[0].join(', ');
  return all.map((r, k) => (r.length ? `${t('{n}. oda', { n: k + 1 })}: ${r.join(', ')}` : null)).filter(Boolean).join('; ');
}

/** Contract 4.1: a paid hotel item's names can change until the check-in day (Istanbul), not after. */
export function canChangeGuestNames(order: { status: string }, item: { vertical: string; checkIn?: string | null; cancelOutcome?: string | null },
  today: string): boolean {
  return order.status === 'CONFIRMED' && item.vertical === 'HOTEL' && !item.cancelOutcome && !!item.checkIn && today <= item.checkIn;
}

/** Draft without empty parts; null when there is nothing to send. */
export function cleanDraft(d: SpecialDraft | null | undefined): SpecialDraft | null {
  if (!d) return null;
  const text = d.text.trim();
  const names = (d.guestNames ?? []).map(r => r.map(n => n.trim().replace(/\s+/g, ' ')).filter(Boolean));
  const any = names.some(r => r.length > 0);
  if (!text && !any) return null;
  return any ? { text, guestNames: names } : { text };
}

export function draftProblem(d: SpecialDraft | null | undefined, t: TFn = trT): string | null {
  if (!d) return null;
  return specialTextProblem(d.text, SPECIAL_REQUEST_MAX, t)
    ?? (d.guestNames ?? []).flat().map(n => guestNameProblem(n, t)).find(Boolean) ?? null;
}

/**
 * Contract 2: HOTEL/CAR/BUS/TOUR items of the create response are in the order of those request lines.
 * Returns {itemId, draft} for the lines with something to send.
 */
export function specialTargets(lines: { vertical: string; special?: SpecialDraft | null }[],
  items: { id: string; vertical: string }[] | null | undefined): { itemId: string; draft: SpecialDraft }[] {
  const isSpecial = (v: string) => v === 'HOTEL' || v === 'CAR' || v === 'BUS' || v === 'TOUR';
  const ls = lines.filter(l => isSpecial(l.vertical));
  const its = (items ?? []).filter(i => isSpecial(i.vertical));
  const out: { itemId: string; draft: SpecialDraft }[] = [];
  ls.forEach((l, k) => {
    const d = cleanDraft(l.special);
    const it = its[k];
    if (d && it && it.vertical === l.vertical) out.push({ itemId: it.id, draft: d });
  });
  return out;
}

export function specialStatusText(status: SpecialRequestView['status'], t: TFn = trT): string | null {
  if (status === 'ACCEPTED') return t('Kabul edildi');
  if (status === 'DECLINED') return t('Karşılayamıyoruz');
  if (status === 'OPEN') return t('Firmanın yanıtı bekleniyor');
  return null;
}

/** "Ayşe Yılmaz, Can Yılmaz" or null. */
export function guestNamesLine(names: string[][] | null | undefined): string | null {
  const all = (names ?? []).flat().filter(Boolean);
  return all.length ? all.join(', ') : null;
}

/** 1c: the "Engelli yolcu" tick of the bus form as a line ("Engelli yolcu: koltuk 5, 7"), null when no seat has it. */
export function busAssistanceLine(passengers: readonly { seatNo?: number; disabled?: boolean }[] | null | undefined,
  t: TFn = trT): string | null {
  const seats = (passengers ?? []).filter(p => p.disabled).map(p => p.seatNo).filter((s): s is number => s != null);
  return seats.length ? t('Engelli yolcu: koltuk {seats}', { seats: seats.join(', ') }) : null;
}

/** 1c: what the tick means and who gets it. */
export const DISABLED_TICK_HINT = 'Otobüs firmasına iletilir ve yolcu listesinde görünür. Binişte yardım veya tekerlekli sandalye için aşağıdaki özel isteğe yazabilirsiniz.';

/** HTML escape for the booking document (customer text is never markup and never a link). */
function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/**
 * Booking document section (contract 2): one line per item with further guests, the request and the company's answer,
 * plus the airline note when the order has flights. Empty string when there is nothing to show.
 */
export function specialRequestsDocHtml(rows: SpecialRequestView[], items: { id: string; vertical: string; description: string; guestFirstName?: string | null; guestLastName?: string | null }[],
  t: TFn = trT): string {
  const parts: string[] = [];
  for (const it of items) {
    const r = rows.find(x => x.orderItemId === it.id);
    if (!r) continue;
    const lines: string[] = [];
    if (r.assistance) lines.push(esc(r.assistance));
    // z5: the lead guest first, then the further names (the block listed only "Nurten Aksoy")
    const names = roomNamesLine([it.guestFirstName, it.guestLastName].filter(Boolean).join(' '), r.guestNames, t);
    if (names) lines.push(`${esc(t('Misafirler'))}: ${esc(names)}`);
    if (r.text) lines.push(`${esc(t('Özel istek'))}: ${esc(r.text)}`);
    const st = specialStatusText(r.status, t);
    if (st) lines.push(esc(r.answerNote ? `${st} · ${r.answerNote}` : st));
    if (lines.length) parts.push(`<p><strong>${esc(it.description)}</strong><br>${lines.join('<br>')}</p>`);
  }
  const flight = items.some(i => i.vertical === 'FLIGHT');
  if (!parts.length && !flight) return '';
  return `<section class="doc-special"><h2>${esc(t('Özel istekler'))}</h2>${parts.join('')}${flight ? `<p>${esc(t(FLIGHT_NEED_TEXT))}</p>` : ''}</section>`;
}

export const specialRequestsApi = {
  put: (orderId: string, itemId: string, d: SpecialDraft & { leadFirstName?: string; leadLastName?: string }) =>
    api.put<SpecialRequestView | null>(`/api/orders/${encodeURIComponent(orderId)}/items/${encodeURIComponent(itemId)}/special-request`, d),
  forOrder: (orderId: string) => api.get<SpecialRequestView[]>(`/api/orders/${encodeURIComponent(orderId)}/special-requests`),
  forPartner: (orgId: string, openOnly: boolean) =>
    api.get<SpecialRequestView[]>(`/api/partner/organizations/${encodeURIComponent(orgId)}/special-requests?status=${openOnly ? 'OPEN' : 'ALL'}`),
  answer: (orgId: string, itemId: string, decision: 'ACCEPTED' | 'DECLINED', note: string) =>
    api.post<SpecialRequestView>(`/api/partner/organizations/${encodeURIComponent(orgId)}/special-requests/${encodeURIComponent(itemId)}/answer`,
      { decision, note: note.trim() || null }),
};

/** After the order exists: sends every draft, never throws; false when one failed (the order page shows the field again). */
/** hog 01.01.2027 (#e15fcad9): a failed save after the order is told, never swallowed. */
export const SPECIAL_SAVE_FAILED = 'Siparişiniz oluşturuldu, ancak misafir adları veya özel isteğiniz kaydedilemedi. Lütfen bunları sipariş sayfasından girin.';

export async function sendSpecialRequests(orderId: string, targets: { itemId: string; draft: SpecialDraft }[]): Promise<boolean> {
  let ok = true;
  for (const x of targets) {
    try { await specialRequestsApi.put(orderId, x.itemId, x.draft); } catch { ok = false; }
  }
  return ok;
}

/**
 * i2-aile-3: what the traveller needs to call the airline about a special need: airline, flight and the booking code
 * (PNR). We hold no airline phone numbers, so none is shown. One line per flight item; empty when there is none.
 */
export function flightNeedFacts(items: readonly { vertical: string; cancelOutcome?: string | null;
  flight?: { airline?: string | null; flightNumber?: string | null; pnr?: string | null } | null }[], t: TFn = trT): string[] {
  return items.filter(i => i.vertical === 'FLIGHT' && !i.cancelOutcome && i.flight).map(i => {
    const f = i.flight as { airline?: string | null; flightNumber?: string | null; pnr?: string | null };
    const who = [f.airline, f.flightNumber].filter(Boolean).join(', ');
    return f.pnr ? t('{flight}: rezervasyon kodu (PNR) {pnr}', { flight: who, pnr: f.pnr })
      : t('{flight}: rezervasyon kodu bilet kesilince burada görünür', { flight: who });
  });
}
