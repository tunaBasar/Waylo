import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';
import { connStub } from './_conn.mjs';

// formatDateTime renders in the local time zone. Pin it so CI (UTC) and local (Europe/Istanbul) runs agree.
// node --test runs each file in its own process, so this does not leak into other test files.
process.env.TZ = 'Europe/Istanbul';

// Compile car.ts, strip the api and partner-car imports, and import via data: URL.
let sequence = 0;
async function mod() {
  const source = await readFile(new URL('../src/lib/car.ts', import.meta.url), 'utf8');
  // Strip the import that pulls in api/types - replace with stubs.
  const stripped = (await connStub()) + '\n' + source
    .replace(/import \{[^}]+\} from '\.\/api';\n?/, '')
    .replace(/import type \{[^}]+\} from '\.\/partner-car';\n?/, '')
    .replace(/ADMIN_CANNOT_PURCHASE_MESSAGE/g, "'Platform yonetıcisi hesabı ile satın alma yapılamaz.'")
    .replace(/SALES_CLOSED_MESSAGE/g, "'Bu ürün su anda satışa kapalı. Lütfen daha sonra tekrar deneyin veya destek ile iletişime geçin.'");
  const { outputText } = ts.transpileModule(stripped, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}#${sequence++}`);
}

const m = await mod();

// ── generateTimeSlots ────────────────────────────────────────────────────────

test('generateTimeSlots returns 48 slots', () => {
  const slots = m.generateTimeSlots();
  assert.strictEqual(slots.length, 48);
});

test('generateTimeSlots first and last', () => {
  const slots = m.generateTimeSlots();
  assert.strictEqual(slots[0], '00:00');
  assert.strictEqual(slots[47], '23:30');
});

test('generateTimeSlots has 30-minute step pattern', () => {
  const slots = m.generateTimeSlots();
  // Verify slots for hour 9
  assert.strictEqual(slots[18], '09:00');
  assert.strictEqual(slots[19], '09:30');
  assert.strictEqual(slots[20], '10:00');
  assert.strictEqual(slots[21], '10:30');
});

// ── toLocalDateTime ──────────────────────────────────────────────────────────

test('toLocalDateTime basic', () => {
  assert.strictEqual(m.toLocalDateTime('2027-03-15', '10:00'), '2027-03-15T10:00:00');
});

test('toLocalDateTime with 30 min', () => {
  assert.strictEqual(m.toLocalDateTime('2027-03-15', '14:30'), '2027-03-15T14:30:00');
});

test('toLocalDateTime midnight', () => {
  assert.strictEqual(m.toLocalDateTime('2027-01-01', '00:00'), '2027-01-01T00:00:00');
});

test('toLocalDateTime last slot', () => {
  assert.strictEqual(m.toLocalDateTime('2027-06-30', '23:30'), '2027-06-30T23:30:00');
});

// ── errorToMessage ────────────────────────────────────────────────────────────

test('errorToMessage NO_VEHICLE_AVAILABLE', () => {
  assert.strictEqual(
    m.errorToMessage('NO_VEHICLE_AVAILABLE', 'fallback'),
    'Seçilen tarihlerde müsait araç bulunamadı.',
  );
});

test('errorToMessage DRIVER_TOO_YOUNG', () => {
  assert.strictEqual(
    m.errorToMessage('DRIVER_TOO_YOUNG', 'fallback'),
    'Sürücü bu araç için gereken en düşük yaşta değil.',
  );
});

test('errorToMessage OUTSIDE_BRANCH_HOURS', () => {
  assert.strictEqual(
    m.errorToMessage('OUTSIDE_BRANCH_HOURS', 'fallback'),
    'Seçilen saat şube çalışma saatleri dışında.',
  );
});

test('errorToMessage INVALID_TIME', () => {
  assert.strictEqual(
    m.errorToMessage('INVALID_TIME', 'fallback'),
    'Geçersiz tarih veya saat formatı.',
  );
});

test('errorToMessage ROUTE_NOT_OFFERED', () => {
  assert.strictEqual(
    m.errorToMessage('ROUTE_NOT_OFFERED', 'fallback'),
    'Giden-dönüş rotası için araç kiralama teklifi bulunmuyor.',
  );
});

test('errorToMessage COMMISSION_RATE_MISSING', () => {
  // walkthrough F29: the customer never sees internal commission jargon
  const msg = m.errorToMessage('COMMISSION_RATE_MISSING', 'fallback');
  assert.ok(msg.includes('satışa kapalı'), msg);
  assert.ok(!/komisyon|commission/i.test(msg), msg);
});

test('errorToMessage ADMIN_CANNOT_PURCHASE', () => {
  const msg = m.errorToMessage('ADMIN_CANNOT_PURCHASE', 'fallback');
  assert.ok(msg.includes('yonet')); // ASCII text from api.ts
});

test('errorToMessage unknown uses fallback', () => {
  assert.strictEqual(
    m.errorToMessage('UNKNOWN_CODE', 'bir hata oluştu'),
    'bir hata oluştu',
  );
});

test('errorToMessage null uses fallback', () => {
  assert.strictEqual(
    m.errorToMessage(null, 'bir hata oluştu'),
    'bir hata oluştu',
  );
});

test('errorToMessage undefined uses fallback', () => {
  assert.strictEqual(
    m.errorToMessage(undefined, 'bir hata oluştu'),
    'bir hata oluştu',
  );
});

// ── formatDateTime ───────────────────────────────────────────────────────────

test('formatDateTime valid ISO', () => {
  const result = m.formatDateTime('2027-03-15T10:30:00+03:00');
  assert.ok(result.length > 0);
  assert.ok(result.includes('2027'));
  assert.ok(result.includes('10'));
});

test('formatDateTime null returns empty', () => {
  assert.strictEqual(m.formatDateTime(null), '');
});

test('formatDateTime undefined returns empty', () => {
  assert.strictEqual(m.formatDateTime(undefined), '');
});

test('formatDateTime invalid returns raw', () => {
  assert.strictEqual(m.formatDateTime('not-a-date'), 'not-a-date');
});

// ── BRANCH_STATUS_LABEL ──────────────────────────────────────────────────────

test('BRANCH_STATUS_LABEL has 3 entries', () => {
  assert.strictEqual(m.BRANCH_STATUS_LABEL['PENDING'], 'Onay bekliyor');
  assert.strictEqual(m.BRANCH_STATUS_LABEL['APPROVED'], 'Onaylandı');
  assert.strictEqual(m.BRANCH_STATUS_LABEL['REJECTED'], 'Reddedildi');
});

// ── RENTAL_STATUS_LABEL ──────────────────────────────────────────────────────

test('RENTAL_STATUS_LABEL has 4 entries', () => {
  assert.strictEqual(m.RENTAL_STATUS_LABEL['HELD'], 'Rezerve edildi');
  assert.strictEqual(m.RENTAL_STATUS_LABEL['CONFIRMED'], 'Onaylı');
  assert.strictEqual(m.RENTAL_STATUS_LABEL['CANCELLED'], 'İptal edildi');
  assert.strictEqual(m.RENTAL_STATUS_LABEL['EXPIRED'], 'Süresi doldu');
});

// ── pickupLeadError (backend RentalRules: pickup at least 2 hours from now) ──

test('pickupLeadError rejects a pickup earlier than now + 2h with a clear message', () => {
  const now = new Date('2026-11-24T17:45:00').getTime();
  assert.match(m.pickupLeadError('2026-11-24T09:00:00', now), /en az 2 saat/);
  assert.match(m.pickupLeadError('2026-11-24T19:30:00', now), /en az 2 saat/);
});

test('pickupLeadError accepts a pickup 2h or more ahead', () => {
  const now = new Date('2026-11-24T17:45:00').getTime();
  assert.strictEqual(m.pickupLeadError('2026-11-24T20:00:00', now), null);
  assert.strictEqual(m.pickupLeadError('2026-11-25T09:00:00', now), null);
});

test('pickupLeadError flags an unparsable value', () => {
  assert.strictEqual(m.pickupLeadError('not-a-dateT09:00:00', new Date('2026-11-24T17:45:00').getTime()), 'Geçersiz tarih veya saat formatı.');
});

// ── Admin sellability (F59) ──────────────────────────────────────────────────

test('adminSellability: a failed org lookup is UNKNOWN, not Kiralanamaz', () => {
  assert.equal(m.adminSellability({ sellable: true, sellabilityKnown: true }), 'SELLABLE');
  assert.equal(m.adminSellability({ sellable: false, sellabilityKnown: true }), 'NOT_SELLABLE');
  assert.equal(m.adminSellability({ sellable: false, sellabilityKnown: false }), 'UNKNOWN');
  // Payload from an older service without the field: trust sellable.
  assert.equal(m.adminSellability({ sellable: false }), 'NOT_SELLABLE');
});

test('adminSellabilityCounts keeps unknown vehicles out of the Kiralanamaz count', () => {
  const counts = m.adminSellabilityCounts([
    { sellable: true, sellabilityKnown: true },
    { sellable: false, sellabilityKnown: true },
    { sellable: false, sellabilityKnown: false },
    { sellable: false, sellabilityKnown: false },
  ]);
  assert.deepEqual(counts, { sellable: 1, notSellable: 1, unknown: 2 });
  assert.match(m.SELLABILITY_UNKNOWN_HINT, /geçici olarak bilinmiyor/);
});

test('offerPlaceName prefers the city offer branchName, else looks the branch up, else undefined', () => {
  const branches = [{ id: 'b1', name: 'Kadıköy Şubesi' }];
  assert.equal(m.offerPlaceName({ branchName: 'Beşiktaş Şubesi', pickupBranchId: 'b1' }, branches), 'Beşiktaş Şubesi');
  assert.equal(m.offerPlaceName({ pickupBranchId: 'b1' }, branches), 'Kadıköy Şubesi');
  assert.equal(m.offerPlaceName({ pickupBranchId: 'zz' }, branches), undefined);
});

test('formatDateTime pads the day and month to two digits (order pay deadline, vouchers)', () => {
  assert.equal(m.formatDateTime('2027-01-01T07:48:00+03:00').replace(',', ''), '01.01.2027 07:48');
});

test('errorToMessage: a connection problem reads the sentence of api.ts, business codes stay first, plain codes still work (PERSONA-FIXES 14.2)', () => {
  assert.equal(m.errorToMessage({ status: 0, code: 'NETWORK', message: 'Sunucuya ulaşılamadı. Bağlantınızı kontrol edip tekrar deneyin.' }, 'Yedek.'), 'Sunucuya ulaşılamadı. Bağlantınızı kontrol edip tekrar deneyin.');
  assert.equal(m.errorToMessage({ status: 0, code: 'TIMEOUT', message: 'Servis şu an yanıt vermiyor. Biraz sonra yeniden deneyin.' }, 'Yedek.'), 'Servis şu an yanıt vermiyor. Biraz sonra yeniden deneyin.');
  assert.match(m.errorToMessage({ status: 503, code: 'SERVICE_UNAVAILABLE', message: 'Servis şu an yanıt vermiyor (yeniden başlıyor olabilir). Biraz sonra tekrar deneyin.' }, 'Yedek.'), /Servis şu an yanıt vermiyor/);
  assert.notEqual(m.errorToMessage({ status: 409, code: 'NO_VEHICLE_AVAILABLE', message: 'x' }, 'Yedek.'), 'Yedek.');
  assert.equal(m.errorToMessage('NO_VEHICLE_AVAILABLE', 'Yedek.'), m.errorToMessage({ status: 409, code: 'NO_VEHICLE_AVAILABLE', message: 'x' }, 'Yedek.'));
  assert.equal(m.errorToMessage({ status: 500, code: 'UNKNOWN', message: 'x' }, 'Yedek.'), 'Yedek.');
  assert.equal(m.errorToMessage(null, 'Yedek.'), 'Yedek.');
});
