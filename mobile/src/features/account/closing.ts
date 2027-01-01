/**
 * D144 1: the account closing in settings: what the server says is still open, and the texts. Pure, import-free, tested.
 * The server refuses the closing (409 OPEN_BUSINESS) while `blocking` is true; the page cannot go around it.
 */
export interface OpenOrder { orderId: string; code: string; status: string; totalAmount: number; currency: string; startsAt: string | null; items: string[]; freeCancelUntil?: string | null }
export interface OpenShare { orderId: string; shareId: string | null; role: 'OWNER' | 'PAYER'; shareStatus: string }
/** D144 (hog): a refund of the last 14 days, still on its way to the card; a warning, never a block. */
export interface RefundUnderway { orderId: string; code: string; amount: number; currency: string; refundedAt: string }
export interface OpenBusiness { blocking: boolean; paidFuture: OpenOrder[]; unpaid: OpenOrder[]; splits: OpenShare[]; refunds?: RefundUnderway[] }

export const CLOSING_PATH = '/api/me/closing';
export const BLOCKED_TEXT = 'Hesabınızı kapatmadan önce aşağıdaki siparişleri tamamlayın ya da iptal edin. Ödenmiş ve tarihi gelmemiş bir sipariş varken hesap kapatılamaz.';
export const CANCEL_AND_REFUND_TEXT = 'İptal et ve iadeyi al';
export const AFTER_TRIP_TEXT = 'Seyahatimden sonra kapatırım';
export const UNPAID_TEXT = 'Ödenmemiş siparişleriniz hesabınız kapanınca iptal edilir.';
export const INVITE_TEXT = 'Ödemediğiniz hesap bölüşme davetleri hesabınız kapanınca reddedilir.';
export const PAID_SHARE_TEXT = 'Ödediğiniz bir pay, bölüşülen sipariş tamamlanana kadar açık kalır. Hesabınızı sipariş tamamlandıktan sonra kapatabilirsiniz.';
export const NOTHING_OPEN_TEXT = 'Açık siparişiniz yok.';

/** Twin of frontend/src/lib/account-closing.ts. "1.250 puanınız hesabınızla birlikte kaybolur." or null without points. */
export const pointsLostText = (points: number): string | null => (points > 0 ? `${points.toLocaleString('tr-TR')} puanınız hesabınızla birlikte kaybolur.` : null);

/** Twin of frontend/src/lib/account-closing.ts. "20.01.2027" in Istanbul, empty without a date. */
export function startText(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(new Date(iso).getTime() + 3 * 3_600_000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getUTCDate())}.${p(d.getUTCMonth() + 1)}.${d.getUTCFullYear()}`;
}

/** Twin of frontend/src/lib/account-closing.ts. "Kaleiçi Yat Limanı Pansiyon, 20.01.2027 · #7b573d2b" */
/** `item` turns the stored Turkish item line into the page language (displayItemText with t); default as stored. */
export const openOrderLine = (o: OpenOrder, item: (line: string) => string = (line) => line): string =>
  `${o.items.map(item).join(', ') || `#${o.code}`}${o.startsAt ? `, ${startText(o.startsAt)}` : ''} · #${o.code}`;

/** Twin of frontend/src/lib/account-closing.ts. The 409 body of DELETE /api/me is the same list. */
export const isOpenBusiness = (v: unknown): v is OpenBusiness =>
  !!v && typeof v === 'object' && Array.isArray((v as OpenBusiness).paidFuture) && typeof (v as OpenBusiness).blocking === 'boolean';

/** D144 2: what the closing deletes and what stays, exactly as the services do it. */
export const WHAT_IS_DELETED_TEXT = 'Kapatınca hesabınız, kayıtlı yolcularınız, favorileriniz, fiyat alarmlarınız, ehliyet bilgileriniz ve fotoğrafları, bildirimleriniz ve bu cihazdaki son aramalarınız silinir; yorumlarınız adınız olmadan kalır.';
export const WHAT_STAYS_TEXT = 'Ödenmiş siparişleriniz ve üzerlerindeki adlar yasal saklama süresince saklanır, gönderilen sipariş e-postalarından yalnız gönderildiği bilgisi kalır; kapatma geri alınamaz.';
/** z6: the page after the closing (/hesap-kapatildi on the web, the same route in the app). */
export const ACCOUNT_CLOSED_TITLE = 'Hesabınız kapatıldı';
export const ACCOUNT_CLOSED_WHY_TEXT = 'Bunları vergi ve tüketici mevzuatının öngördüğü süre boyunca saklamak zorundayız; süre dolunca silinir.';
export const ACCOUNT_CLOSED_MAIL_TEXT = 'Kapatmayı doğrulayan bir e-posta adresinize yolda. Bir sorunuz olursa İletişim sayfasındaki adrese yazabilirsiniz.';

/** D144 4: "Verilerimi iste": the support form with the KVKK topic; the legal time and what is sent. No self-made export. */
export const PERSONAL_DATA_PATH_WEB = '/support?topic=PERSONAL_DATA';
export const PERSONAL_DATA_PATH_APP = '/support/new?topic=PERSONAL_DATA';
export const PERSONAL_DATA_TITLE = 'Verilerimi iste';
export const PERSONAL_DATA_TEXT = 'Verilerinizi öğrenme ve bir kopyasını isteme hakkınız KVKK madde 11 ile tanınır; madde 13 gereği başvurunuzu en geç 30 gün içinde e-postayla yanıtlarız (olağan destek yanıt süresinden ayrıdır) ve başvurunuzu aldığımızı hemen e-postayla bildiririz. Size hesabınızdaki kişisel verileri (ad, e-posta, telefon, kayıtlı yolcular, siparişler, ehliyet bilgileri, yorumlar) ve bunları neden, ne kadar süre sakladığımızı göndeririz.';

/**
 * Twin of frontend/src/lib/account-closing.ts. D144 (hog): refunds on their way and open disputes do not block the closing, but the customer must see them and tick
 * that he read them. One sentence each; empty when there is nothing to warn about.
 */
export const DISPUTE_WARNING_TEXT = 'Açık itirazınız var, kapatırsanız yanıtı göremezsiniz.';
export const REFUND_WARNING_TEXT = '{amount} iade edildi (#{code}). Tutarın kartınıza yansıması bankanıza göre birkaç iş günü sürebilir; bu, hesabınızı kapatmanıza engel değildir. Hesabınız kapandıktan sonra sormak isterseniz İletişim sayfasındaki adrese sipariş numarası #{code} ile yazın.';
export const WARNINGS_READ_TEXT = 'Bu uyarıları okudum, yine de kapatmak istiyorum.';
type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const plain: TFn = (raw, v) => (v ? raw.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : raw);
const money = (n: number, c: string) => `${n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${c === 'TRY' ? 'TL' : c}`;
export function closingWarnings(b: Pick<OpenBusiness, 'refunds'> | null, openDisputes: number, t: TFn = plain): string[] {
  const out: string[] = [];
  if (openDisputes > 0) out.push(t(DISPUTE_WARNING_TEXT));
  for (const r of b?.refunds ?? []) out.push(t(REFUND_WARNING_TEXT, { amount: money(r.amount, r.currency), code: r.code }));
  return out;
}

/**
 * z6: the Tehlikeli Bölge says at once, before "Hesabı Sil", what is open: the headline, and per paid trip the free
 * cancellation line. 00:00 Istanbul means the end of the day before (same rule as the booking document).
 */
export const NOTHING_AHEAD_TEXT = 'Açık seyahatiniz ve bekleyen iadeniz yok.';
export const paidTripsHeadline = (b: Pick<OpenBusiness, 'paidFuture'>, t: TFn = plain): string | null =>
  b.paidFuture.length ? t('İleride {count} ödenmiş seyahatiniz var.', { count: b.paidFuture.length }) : null;
export const nothingAhead = (b: OpenBusiness): boolean =>
  !b.paidFuture.length && !b.unpaid.length && !b.splits.length && !(b.refunds ?? []).length;
export function freeCancelLine(iso: string | null | undefined, t: TFn = plain): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return null;
  const d = new Date(ms + 3 * 3_600_000);
  const p = (n: number) => String(n).padStart(2, '0');
  const date = (x: Date) => `${p(x.getUTCDate())}.${p(x.getUTCMonth() + 1)}.${x.getUTCFullYear()}`;
  if (d.getUTCHours() === 0 && d.getUTCMinutes() === 0) return t('{date} gün sonuna kadar ücretsiz iptal', { date: date(new Date(d.getTime() - 60_000)) });
  return t('{time} saatine kadar ücretsiz iptal', { time: `${date(d)} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}` });
}

/** z6 (KVKK m.11): the support form opens with this subject and message already written; the customer only sends it. */
export const PERSONAL_DATA_SUBJECT = 'Kişisel verilerimin bir kopyasını istiyorum';
export const PERSONAL_DATA_MESSAGE = 'KVKK madde 11 kapsamında, hesabımdaki kişisel verilerin bir kopyasını ve bunların hangi amaçla, ne kadar süre saklandığını e-posta adresime göndermenizi rica ederim.';
export const PERSONAL_DATA_BEFORE_CLOSING = 'Kapatmadan önce verilerinizin bir kopyasını isteyebilirsiniz.';
