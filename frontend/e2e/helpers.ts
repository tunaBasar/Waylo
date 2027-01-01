import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import { deflateSync } from 'node:zlib';
import path from 'node:path';
import { expect, type BrowserContext, type Locator, type Page } from '@playwright/test';

/** A random checksum-valid VKN (10 digits, GİB algorithm): hotel, car and bus services reject any other tax number. */
export function randomVkn(): string {
  const base = Array.from(randomBytes(9), b => b % 10);
  let sum = 0;
  base.forEach((c, i) => {
    const t = (c + 9 - i) % 10;
    let v = (t * 2 ** (9 - i)) % 9;
    if (t !== 0 && v === 0) v = 9;
    sum += v;
  });
  return base.join('') + String((10 - (sum % 10)) % 10);
}

/** A random IBAN with a valid mod-97 check (TR, bank 00061): a fixed one is already used by another account. */
export function randomTrIban(): string {
  const bban = '00061' + '0' + Array.from(randomBytes(16), b => b % 10).join('');
  let rem = 0;
  for (const c of bban + '292700') rem = (rem * 10 + Number(c)) % 97; // 'TR00' -> 29 27 00, digits "292700"
  return `TR${String(98 - rem).padStart(2, '0')}${bban}`;
}

export const API = process.env.E2E_API_URL || 'http://localhost:8080';
const ROOT = path.resolve(__dirname, '..', '..');
const STATE_FILE = path.join(__dirname, '.state.json');

export interface Account { email: string; password: string }
/** Untyped JSON default for fixture calls. Callers that assert on fields pass an explicit type argument. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Loose = any;
/** Body of POST /api/auth/login (auth-service AuthResponse). */
export interface Session { token: string; refreshToken: string; userId: string; email: string; firstName: string; lastName: string; role: string; emailVerified: boolean }
export interface State {
  customer: Account;
  hotelPartner: Account;
  carPartner: Account;
  hotelOrgId: string;
  carOrgId: string;
  hotelId: string;
  hotelName: string;
  hotelCity: string;
  roomName: string;
  planName: string;
  checkIn: string;
  checkOut: string;
  nightsTotal: number;
  carCity: string;
  branchA: string;
  branchB: string;
  carBranchAName: string;
  carBranchBName: string;
  orgIds: string[];
  emails: string[];
  orderIds: string[];
  hotelOrderId?: string;
  hotelItemId?: string;
}

export function loadState(): State { return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')); }
export function saveState(s: State) { fs.writeFileSync(STATE_FILE, JSON.stringify(s), { mode: 0o600 }); }
export function stateExists() { return fs.existsSync(STATE_FILE); }
export function removeState() { fs.rmSync(STATE_FILE, { force: true }); }
export function patchState(p: Partial<State>) { saveState({ ...loadState(), ...p }); }

export function envValue(key: string): string {
  for (const line of fs.readFileSync(path.join(ROOT, '.env'), 'utf8').split('\n')) {
    if (line.startsWith(key + '=')) return line.slice(key.length + 1).trim().replace(/^["']|["']$/g, '');
  }
  throw new Error(`${key} missing in .env`);
}

export function adminAccount(): Account {
  return { email: envValue('WAYLO_BOOTSTRAP_ADMIN_EMAIL'), password: envValue('WAYLO_BOOTSTRAP_ADMIN_PASSWORD') };
}

export function psql(db: string, sql: string): string {
  return execFileSync('docker', ['exec', 'waylo-postgres', 'psql', '-U', 'waylo', '-d', db, '-tAc', sql], { encoding: 'utf8' }).trim();
}

export async function api<T = Loose>(method: string, p: string, body?: unknown, token?: string, form?: FormData): Promise<{ status: number; data: T }> {
  const headers: Record<string, string> = {};
  if (!form) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(API + p, { method, headers, body: form ?? (body === undefined ? undefined : JSON.stringify(body)) });
  const text = await res.text();
  let json: { data?: unknown } | null = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* not json */ }
  return { status: res.status, data: json?.data as T };
}

export async function must<T = Loose>(method: string, p: string, body?: unknown, token?: string): Promise<T> {
  const r = await api<T>(method, p, body, token);
  if (r.status >= 300) throw new Error(`${method} ${p} -> ${r.status}`);
  return r.data;
}

const sessions = new Map<string, { at: number; data: Session }>();

/** Logs in once per account per 5 minutes (the gateway limits /api/auth/login per IP), retrying on 429. */
export async function login(a: Account): Promise<Session> {
  const hit = sessions.get(a.email);
  if (hit && Date.now() - hit.at < 300_000) return hit.data;
  for (let i = 0; ; i++) {
    // D73: remembered family; the tokens go to localStorage (persistAuth), which storageState and new tabs keep.
    const r = await api<Session>('POST', '/api/auth/login', { ...a, rememberMe: true });
    if (r.status === 429 && i < 8) { await sleep(10_000); continue; }
    if (r.status >= 300) throw new Error(`login -> ${r.status}`);
    sessions.set(a.email, { at: Date.now(), data: r.data });
    return r.data;
  }
}

export const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

/** Registers + verifies a user. The gateway limits register to 5/min, so callers space them out. */
export async function createUser(prefix: string, first: string): Promise<Account> {
  const email = `e2e-${prefix}-${randomBytes(5).toString('hex')}@example.test`;
  const password = 'E2e1' + randomBytes(14).toString('base64url');
  await must('POST', '/api/auth/register', { firstName: first, lastName: 'E2E', email, password });
  psql('auth_db', `UPDATE users SET email_verified = true WHERE email = '${email}'`);
  await sleep(13_000);
  return { email, password };
}

/** Puts the user's tokens into localStorage before any page script runs. */
export async function signIn(context: BrowserContext, a: Account) {
  const t = await login(a);
  const user = JSON.stringify({ id: t.userId, firstName: t.firstName, lastName: t.lastName, email: t.email, role: t.role, emailVerified: t.emailVerified });
  await context.addInitScript(([tok, ref, u]) => {
    localStorage.setItem('waylo_token', tok);
    localStorage.setItem('waylo_refresh', ref);
    localStorage.setItem('waylo_user', u);
  }, [t.token, t.refreshToken, user]);
  return t.token;
}

/** Fails when a material symbol ligature name is visible as words (icon font not applied). */
export async function expectNoRawIcons(page: Page) {
  await page.waitForLoadState('load');
  const scan = () => page.evaluate(async () => {
    await document.fonts.ready;
    const out: string[] = [];
    document.querySelectorAll('.material-symbols-outlined').forEach(el => {
      const box = el.getBoundingClientRect();
      if (box.width === 0 && box.height === 0) return;
      const text = (el.textContent || '').trim();
      if (text.length <= 2) return;
      // Measure the drawn glyphs, not the element box (a tab bar gives its icon a wide box): a ligature draws about one
      // em wide, the word "calendar_month" in a text font is many em wide.
      const range = document.createRange();
      range.selectNodeContents(el);
      const drawn = range.getBoundingClientRect().width;
      const size = parseFloat(getComputedStyle(el).fontSize) || 24;
      if (drawn > size * 1.8) out.push(text);
    });
    return out;
  });
  // Allow the icon font a few seconds to swap in, then the list must be empty.
  await expect.poll(scan, { message: 'icons rendered as raw text', timeout: 8_000 }).toEqual([]);
}

/**
 * Deletes orders and every row that hangs on them (payments, escrow, ledger, split, legal acceptance, invoice, promo
 * reservation, loyalty, vouchers). Best effort per statement; an empty list does nothing.
 */
export function deleteOrders(orderIds: string[]) {
  const list = [...new Set(orderIds.filter(x => /^[0-9a-f-]{36}$/.test(x)))];
  if (!list.length) return;
  const ids = list.map(x => `'${x}'`).join(',');
  const run = (db: string, sql: string) => { try { psql(db, sql); } catch { /* table missing or row gone: continue */ } };
  run('payment_db', 'ALTER TABLE ledger_entries DISABLE TRIGGER trg_ledger_entries_no_update_delete');
  try {
    run('payment_db', `DELETE FROM ledger_entries WHERE order_id IN (${ids})`);
    run('payment_db', `DELETE FROM escrow_items WHERE order_id IN (${ids})`);
    run('payment_db', `DELETE FROM payment_reconciliations WHERE order_id IN (${ids})`);
    run('payment_db', `DELETE FROM share_item_allocations WHERE payment_intent_id IN (SELECT id FROM payment_intents WHERE order_id IN (${ids}))`);
    run('payment_db', `DELETE FROM payment_checkout_sessions WHERE intent_id IN (SELECT id FROM payment_intents WHERE order_id IN (${ids}))`);
    run('payment_db', `DELETE FROM payment_intents WHERE order_id IN (${ids})`);
  } finally {
    // never through the forgiving wrapper: a ledger left without its append-only trigger must stop the run
    const on = () => psql('payment_db', 'ALTER TABLE ledger_entries ENABLE TRIGGER trg_ledger_entries_no_update_delete');
    try { on(); } catch { on(); }
    const state = psql('payment_db', "SELECT tgenabled FROM pg_trigger WHERE tgname = 'trg_ledger_entries_no_update_delete'");
    if (state !== 'O') throw new Error(`ledger trigger not enabled after clean-up (tgenabled=${state || 'missing'})`);
  }
  run('package_booking_db', `DELETE FROM vouchers WHERE order_item_id IN (SELECT id FROM order_items WHERE order_id IN (${ids}))`);
  run('package_booking_db', `DELETE FROM tour_holds WHERE order_id IN (${ids})`);
  run('package_booking_db', `DELETE FROM order_items WHERE order_id IN (${ids})`);
  run('package_booking_db', `DELETE FROM split_consent_codes WHERE share_id IN (SELECT id FROM order_split_shares WHERE order_id IN (${ids}))`);
  run('package_booking_db', `DELETE FROM order_split_shares WHERE order_id IN (${ids})`);
  run('package_booking_db', `DELETE FROM order_splits WHERE order_id IN (${ids})`);
  run('package_booking_db', `DELETE FROM order_legal_acceptances WHERE order_id IN (${ids})`);
  run('package_booking_db', `DELETE FROM order_invoices WHERE order_id IN (${ids})`);
  run('package_booking_db', `DELETE FROM orders WHERE id IN (${ids})`);
  run('pricing_db', `DELETE FROM promo_reservations WHERE order_id IN (${ids})`);
  run('crm_db', `DELETE FROM loyalty_transactions WHERE order_id IN (${ids})`);
}

export function isoDate(daysAhead: number): string {
  const d = new Date(Date.now() + daysAhead * 86_400_000);
  return d.toISOString().slice(0, 10);
}

/** Solid colour RGB PNG built with node zlib (same layout as png() in scripts/test-hotel-media.py). */
export function pngBuffer(w: number, h: number): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc32 = (b: Buffer) => {
    let c = 0xffffffff;
    for (const x of b) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: w }, () => [0x80, 0x40, 0xc0]).flat())]);
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** 1x1 JPEG (magic bytes FF D8 FF are all the backend sniffs), used as the licence photo of the fixture customer. */
export const TINY_JPEG = Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', 'base64');

/** Minimal PDF (bytes start with %PDF-, all the backend sniffs) used for the hotel documents of the fixtures. */
export const TINY_PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n', 'latin1');

/**
 * Makes the hotel documents APPROVED through the real API (PARTNER-ONBOARDING-CONTRACT 1.5/3): publication requests answer
 * 409 DOCUMENTS_MISSING otherwise. Uploads the organization's TAX_CERTIFICATE when none is APPROVED and the hotel's
 * TOURISM_CERTIFICATE, then approves them as admin. Document numbers are visibly test data. Idempotent.
 */
export async function ensureHotelDocuments(orgId: string, hotelId: string, ownerToken: string, adminToken: string) {
  const P = `/api/partner/organizations/${orgId}/hotel-documents`;
  const status = await must<{ requirements: { type: string; hotelId: string | null; state: string }[] }>('GET', `${P}/status`, undefined, ownerToken);
  const reqs = status.requirements ?? [];
  const need: { type: string; number: string; hotel?: string }[] = [];
  const hex = () => randomBytes(3).toString('hex');
  if (!reqs.some(r => r.type === 'TAX_CERTIFICATE' && r.state === 'APPROVED')) need.push({ type: 'TAX_CERTIFICATE', number: randomVkn() });
  if (!reqs.some(r => r.type === 'TOURISM_CERTIFICATE' && r.hotelId === hotelId && r.state === 'APPROVED')) need.push({ type: 'TOURISM_CERTIFICATE', number: `TEST-TB-${hex()}`, hotel: hotelId });
  for (const n of need) {
    const form = new FormData();
    form.set('file', new Blob([TINY_PDF], { type: 'application/pdf' }), 'belge.pdf');
    form.set('type', n.type);
    form.set('documentNumber', n.number);
    if (n.hotel) form.set('hotelId', n.hotel);
    const up = await api<{ id: string }>('POST', P, undefined, ownerToken, form);
    if (up.status !== 201) throw new Error(`hotel document upload ${n.type} -> ${up.status}`);
    await must('POST', `/api/admin/hotel-documents/${up.data.id}/approve`, undefined, adminToken);
  }
}

/** Uploads a valid driving licence for the customer through the real API and has the admin approve it (car orders need it). */
export async function uploadApprovedLicence(customer: Account, adminToken: string) {
  const t = await login(customer);
  const form = new FormData();
  form.set('front', new Blob([TINY_JPEG], { type: 'image/jpeg' }), 'front.jpg');
  form.set('back', new Blob([TINY_JPEG], { type: 'image/jpeg' }), 'back.jpg');
  form.set('fullName', 'Musteri E2E');
  form.set('licenceClass', 'B');
  form.set('birthDate', '1985-03-15');
  form.set('issueDate', '2010-06-01');
  form.set('expiryDate', isoDate(3650));
  const up = await api('POST', '/api/driver-licence', undefined, t.token, form);
  if (up.status !== 200 && up.status !== 201) throw new Error(`licence upload -> ${up.status}`);
  const pending = await must<Loose[]>('GET', '/api/admin/driver-licences?status=PENDING', undefined, adminToken);
  const mine = pending.find(l => l.userId === t.userId);
  if (!mine) throw new Error('licence not in the admin pending list');
  await must('POST', `/api/admin/driver-licences/${mine.id}/approve`, undefined, adminToken);
}

/**
 * Polls public GET endpoints every 2 s until each response body mentions its needle (hotel-service hides hotels of
 * organizations its 30 s ActiveOrganizationIdsCache does not list as ACTIVE yet), at most 60 s, then throws.
 */
export async function waitForPublicVisible(checks: { path: string; needle: string }[], timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs;
  let pending = checks;
  for (;;) {
    const next: typeof checks = [];
    for (const c of pending) {
      const r = await api('GET', c.path);
      if (!(r.status === 200 && JSON.stringify(r.data ?? null).includes(c.needle))) next.push(c);
    }
    pending = next;
    if (!pending.length) return;
    if (Date.now() > deadline) throw new Error(`e2e fixture not publicly visible after ${timeoutMs / 1000}s: ${pending.map(c => `${c.path} (missing ${c.needle})`).join(', ')}`);
    await sleep(2000);
  }
}

/** Creates a user like createUser and records the e-mail in the state so global-teardown removes it. */
export async function createTrackedUser(prefix: string, first: string): Promise<Account> {
  const a = await createUser(prefix, first);
  patchState({ emails: [...loadState().emails, a.email] });
  return a;
}

/** "Ayse Kaya" -> "Ayse K." (crm FriendService.displayName), the name friends see in the split UI. */
export function friendDisplayName(first: string, last = 'E2E'): string {
  return `${first} ${last.charAt(0)}.`;
}

/** Drives components/calendar/DateField: opens the field, picks year and month, clicks the day (yyyy-MM-dd). */
export async function pickDate(page: Page, field: Locator, iso: string): Promise<void> {
  await field.click();
  const dialog = page.getByRole('dialog');
  const [year, month] = iso.split('-');
  await dialog.getByLabel('Yıl').selectOption(year);
  await dialog.getByLabel('Ay', { exact: true }).selectOption(String(Number(month)));
  await dialog.locator(`[data-cal-day="${iso}"]`).click();
  await expect(dialog).toHaveCount(0);
}

/**
 * Sandbox payment of one order card. Since 31.12 the pre-information form and distance sales contract must be accepted
 * first. Since 052eea6f the pay button stays pressable: a press with the box unticked pays nothing and moves the focus
 * to the box (this helper checks that, then ticks and pays).
 */
export async function payTestOrder(card: Locator): Promise<void> {
  const pay = card.getByRole('button', { name: 'Ödeme yap (TEST ÖDEME)' });
  // the box saves the acceptance on the server first and only then shows as ticked (LegalAcceptBox), so click and wait
  const box = card.getByRole('checkbox', { name: /Ön bilgilendirme formunu ve mesafeli satış sözleşmesini okudum/ });
  await expect(box).not.toBeChecked();
  await pay.click();
  await expect(box).toBeFocused();
  await expect(pay).toBeVisible(); // nothing was paid
  await box.click();
  await expect(box).toBeChecked();
  await expect(pay).toBeEnabled();
  await pay.click();
}

/** A split share: like payTestOrder, the own share's acceptance box (only for that share) comes before "Payımı öde". */
export async function payOwnShare(card: Locator): Promise<void> {
  const pay = card.getByTestId('split-pay-mine');
  const box = card.getByTestId('legal-accept-box');
  await expect(box).not.toBeChecked(); // the button stays pressable since 052eea6f, the box is the gate
  await box.click();
  await expect(box).toBeChecked();
  await expect(pay).toBeEnabled();
  await pay.click();
}

/**
 * Picks the return branch of the car search by branch name. Since af101e18 the list loads after the pickup branch
 * (GET /api/car-branches/{id}/returns) and the texts are "Name (City) (aldığınız şube)" or "Name (City), tek yön +fee".
 */
export async function pickReturnBranch(ret: Locator, branchName: string) {
  const option = ret.locator('option', { hasText: branchName });
  await expect(option).toHaveCount(1, { timeout: 15_000 });
  await ret.selectOption(await option.getAttribute('value') ?? '');
}

/** D137 (0ee84246): a publication request needs a description and at least 3 photos. Uploads 3 distinct PNGs of 800x600+. */
export async function addPublicationPhotos(hotelId: string, token: string) {
  for (const [w, hgt] of [[800, 600], [810, 605], [820, 610]]) {
    const form = new FormData();
    form.set('file', new Blob([new Uint8Array(pngBuffer(w, hgt))], { type: 'image/png' }), `e2e-pub-${w}.png`);
    const up = await api('POST', `/api/hotels/${hotelId}/media`, undefined, token, form);
    if (up.status !== 201) throw new Error(`publication photo upload ${up.status}`);
  }
}
