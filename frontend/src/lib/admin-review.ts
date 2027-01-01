/**
 * Pure helpers of the admin review screens (PERSONA-FIXES-CONTRACT section 5). No imports, so node tests load the
 * file directly.
 */

/**
 * One smallest length for every admin rejection, return, suspension and take-back reason (w1-operasyon 01.01.2027: it was
 * 1 for car and bus documents, 3 for applications and licences, 5 for agency documents, tours and publications). 5 is
 * the largest minimum any service checks (tours, agency documents, hotel media, payouts), so no server refuses it.
 */
export const REJECT_REASON_MIN = 5;

/** A decision reason: trimmed length within min..max. */
export function reasonValid(reason: string, min = REJECT_REASON_MIN, max = 500): boolean {
  const n = reason.trim().length;
  return n >= min && n <= max;
}

/** How "Belgeyi aç" shows a file inside the page. */
export type PreviewKind = 'pdf' | 'image' | 'other';

export function previewKind(contentType: string | null | undefined, fileName?: string | null): PreviewKind {
  const type = (contentType ?? '').toLowerCase();
  const name = (fileName ?? '').toLowerCase();
  if (type === 'application/pdf' || name.endsWith('.pdf')) return 'pdf';
  if (type.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/.test(name)) return 'image';
  return 'other';
}

function stamp(at: string): string {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return at;
  return d.toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Istanbul' });
}

/**
 * "Onaylayan: Ayşe Yılmaz, 31.12.2026 05:10" style line (5.7). Pending rows and rows without a review time give
 * null. An unknown reviewer is shown as "bir yönetici", never as an id.
 */
export function decisionLine(status: string, reviewedAt: string | null | undefined,
                             reviewerName: string | null | undefined, revokedAt?: string | null): string | null {
  if (!reviewedAt || status === 'PENDING') return null;
  const who = reviewerName && reviewerName.trim() ? reviewerName.trim() : 'bir yönetici';
  if (status === 'APPROVED') return `Onaylayan: ${who}, ${stamp(reviewedAt)}`;
  if (status === 'REJECTED' && revokedAt) return `Onayı geri alan: ${who}, ${stamp(reviewedAt)}`;
  if (status === 'REJECTED') return `Reddeden: ${who}, ${stamp(reviewedAt)}`;
  return `Son karar: ${who}, ${stamp(reviewedAt)}`;
}

/** Display name of an admin user, e-mail when the name is empty. */
export function personName(p: { firstName?: string | null; lastName?: string | null; email?: string | null } | null | undefined): string | null {
  if (!p) return null;
  const full = `${p.firstName ?? ''} ${p.lastName ?? ''}`.trim();
  return full || p.email || null;
}

// ---- search (5.6)

/** Lower-case, Turkish aware, without spaces at the ends. "İSTANBUL" and "istanbul" match. */
export function fold(text: string | null | undefined): string {
  return (text ?? '').toLocaleLowerCase('tr-TR').trim();
}

/** True when every word of the query occurs in one of the fields. An empty query matches everything. */
export function matchesQuery(query: string, ...fields: (string | null | undefined)[]): boolean {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const hay = fields.map(f => fold(f).replace(/\s+/g, ' ')).join(' | ');
  const compact = hay.replace(/\s+/g, '');
  return words.every(w => hay.includes(w) || compact.includes(w));
}

/** Order search box: 8 hex characters (with or without #) is an order number, 2+ characters a customer, else nothing. */
export function orderSearchMode(raw: string): { kind: 'none' } | { kind: 'code'; code: string } | { kind: 'customer'; text: string } {
  const t = raw.trim();
  const code = t.replace(/^#/, '').toLowerCase();
  if (/^[0-9a-f]{8}$/.test(code)) return { kind: 'code', code };
  if (t.length >= 2) return { kind: 'customer', text: t };
  return { kind: 'none' };
}

const SUPPORT_TOPIC: Record<string, string> = {
  GENERAL: 'Genel soru',
  BEFORE_ORDER: 'Satın almadan önce bir soru',
  ACCESSIBILITY: 'Erişilebilirlik ve özel ihtiyaç',
  BUSINESS: 'İşletme başvurusu ve panel',
  PERSONAL_DATA: 'Kişisel verilerim (KVKK)',
  DATE_CHANGE: 'Tarih değişikliği',
};

/** "Sipariş #3f2a9c01" or, for a case without an order, "Siparişsiz talep · {konu}". Never prints "null". */
export function supportCaseOrigin(c: { orderId?: string | null; topic?: string | null }): string {
  if (c.orderId) return `Sipariş #${c.orderId.slice(0, 8)}${c.topic === 'DATE_CHANGE' ? ` · ${SUPPORT_TOPIC.DATE_CHANGE}` : ''}`;
  const topic = c.topic ? SUPPORT_TOPIC[c.topic] : undefined;
  return topic ? `Siparişsiz talep · ${topic}` : 'Siparişsiz talep';
}

// ---- waiting work (5.1)

export interface WaitingSource {
  key: string;
  label: string;
  href: string;
}

/** One loaded count. `count` null means the source failed and shows "yüklenemedi", never 0. */
export interface WaitingCount extends WaitingSource {
  count: number | null;
  oldestAt: string | null;
}

/** Count and oldest creation time of the rows, newest or oldest first does not matter. */
export function summarize(createdAts: (string | null | undefined)[]): { count: number; oldestAt: string | null } {
  let oldest: string | null = null;
  let oldestMs = Infinity;
  for (const at of createdAts) {
    if (!at) continue;
    const ms = new Date(at).getTime();
    if (!Number.isNaN(ms) && ms < oldestMs) { oldestMs = ms; oldest = at; }
  }
  return { count: createdAts.length, oldestAt: oldest };
}

/** "3 gündür", "5 saattir", "12 dakikadır", "az önce". Null when no age is known. */
export function waitingAge(oldestAt: string | null, now: number = Date.now()): string | null {
  if (!oldestAt) return null;
  const ms = now - new Date(oldestAt).getTime();
  if (Number.isNaN(ms)) return null;
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return 'az önce';
  if (minutes < 60) return `${minutes} dakikadır`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} saattir`;
  return `${Math.floor(hours / 24)} gündür`;
}

/** Text of a count: "yüklenemedi" for a failed source, else the number. */
export function countText(count: number | null): string {
  return count === null ? 'yüklenemedi' : String(count);
}

/**
 * Menu label with the waiting count of its queues: "Araç Belgeleri (3)". Nothing is added when nothing waits or a
 * count failed (the admin home then says "yüklenemedi"), so a failure never reads as 0.
 */
export function menuLabel(label: string, counts: { count: number | null }[] | undefined): string {
  const known = (counts ?? []).filter(c => c.count !== null).reduce((sum, c) => sum + (c.count ?? 0), 0);
  return known > 0 ? `${label} (${known})` : label;
}

/** Runs every loader, a failing one gives count null and never stops the others. */
export async function loadWaiting(sources: (WaitingSource & { load: () => Promise<{ count: number; oldestAt: string | null }> })[]): Promise<WaitingCount[]> {
  const results = await Promise.allSettled(sources.map(s => s.load()));
  return sources.map((s, i) => {
    const r = results[i];
    const { key, label, href } = s;
    return r.status === 'fulfilled'
      ? { key, label, href, count: r.value.count, oldestAt: r.value.oldestAt }
      : { key, label, href, count: null, oldestAt: null };
  });
}

// ---- tax numbers (5.3), same rules as the services

/** VKN: 10 digits with the Gelir İdaresi checksum. */
export function validVkn(value: string): boolean {
  if (!/^\d{10}$/.test(value)) return false;
  const d = value.split('').map(Number);
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    const t = (d[i] + 9 - i) % 10;
    if (t === 0) continue;
    let p = (t * 2 ** (9 - i)) % 9;
    if (p === 0) p = 9;
    sum += p;
  }
  return (10 - (sum % 10)) % 10 === d[9];
}

/** T.C. kimlik number: 11 digits, first not 0, two check digits. */
export function validTckn(value: string): boolean {
  if (!/^[1-9]\d{10}$/.test(value)) return false;
  const d = value.split('').map(Number);
  const odd = d[0] + d[2] + d[4] + d[6] + d[8];
  const even = d[1] + d[3] + d[5] + d[7];
  if ((((odd * 7 - even) % 10) + 10) % 10 !== d[9]) return false;
  return d.slice(0, 10).reduce((a, b) => a + b, 0) % 10 === d[10];
}

export function validTaxNumber(value: string): boolean {
  const v = value.trim();
  return validVkn(v) || validTckn(v);
}

/**
 * Which number a partner gave (w1-operasyon 01.01.2027): a company gives its 10 digit VKN, a sole trader (şahıs
 * işletmesi) may give his 11 digit T.C. kimlik number instead, which is a valid tax number. The line tells the reviewer,
 * so a sole trader is not rejected for 11 digits. tone 'warn' when neither checksum holds.
 */
export function taxNumberKind(value: string | null | undefined): { text: string; tone: 'ok' | 'warn' } | null {
  const v = (value ?? '').replace(/\s/g, '');
  if (!v) return null;
  if (validVkn(v)) return { text: 'Vergi kimlik numarası (10 hane)', tone: 'ok' };
  if (validTckn(v)) return { text: 'T.C. kimlik numarası (11 hane): şahıs işletmesinin vergi numarası olarak geçerlidir', tone: 'ok' };
  if (/^\d{10}$/.test(v)) return { text: '10 hane, ancak vergi kimlik numarası doğrulaması tutmuyor', tone: 'warn' };
  if (/^\d{11}$/.test(v)) return { text: '11 hane, ancak T.C. kimlik numarası doğrulaması tutmuyor', tone: 'warn' };
  return { text: `Ne 10 haneli vergi numarası ne 11 haneli T.C. kimlik numarası (${v.length} karakter)`, tone: 'warn' };
}

/** An organization holding a tax certificate with a number, from a number-usage endpoint. */
export interface NumberUsage { organizationId: string; organizationName: string | null }

/** Names of the other organizations, one per id, unnamed ones as "adı bilinmeyen işletme". */
export function otherOrganizations(rows: NumberUsage[], ownOrganizationId: string): string[] {
  const seen = new Map<string, string>();
  for (const r of rows) {
    if (r.organizationId === ownOrganizationId || seen.has(r.organizationId)) continue;
    seen.set(r.organizationId, r.organizationName || 'adı bilinmeyen işletme');
  }
  return [...seen.values()];
}

/** "Bu numara 2 işletmede daha var: A, B" or null when no other organization uses it. */
export function numberUsageWarning(otherNames: string[]): string | null {
  if (otherNames.length === 0) return null;
  return `Bu numara ${otherNames.length} işletmede daha var: ${otherNames.join(', ')}`;
}

export interface TaxDocRow { organizationId: string; type: string; documentNumber: string | null; createdAt: string | null }

/** Organization id -> number of its newest TAX_CERTIFICATE over every service (5.8 companies table). */
export function newestTaxNumbers(rows: TaxDocRow[]): Record<string, string> {
  const best: Record<string, { at: number; number: string }> = {};
  for (const r of rows) {
    if (r.type !== 'TAX_CERTIFICATE' || !r.documentNumber) continue;
    const parsed = r.createdAt ? new Date(r.createdAt).getTime() : 0;
    const at = Number.isFinite(parsed) ? parsed : 0;
    const cur = best[r.organizationId];
    if (!cur || at > cur.at) best[r.organizationId] = { at, number: r.documentNumber };
  }
  return Object.fromEntries(Object.entries(best).map(([k, v]) => [k, v.number]));
}

/** w1 (01.01.2027): company of an admin document row: the name, "Silinmiş işletme" when auth-service no longer has it, else "-". */
export const orgNameText = (name: string | null | undefined, deleted?: boolean): string => name || (deleted ? 'Silinmiş işletme' : '-');
