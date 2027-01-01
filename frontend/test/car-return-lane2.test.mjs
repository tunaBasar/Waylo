import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { loadLib } from './_i18n.mjs';

// Car return lane 2 (01.01.2027): late and fuel hints, "Araçta" / "Tamamlandı", the deposit sentence, twin with the app.
const r = await loadLib('car-return.ts');

test('late return: minutes after the planned return and the Turkish text', () => {
  assert.equal(r.lateMinutes('2027-03-10T09:00:00Z', '2027-03-10T12:20:00Z'), 200);
  assert.equal(r.lateMinutes('2027-03-10T09:00:00Z', '2027-03-10T09:00:00Z'), null);
  assert.equal(r.lateMinutes('2027-03-10T09:00:00Z', '2027-03-10T08:00:00Z'), null);
  assert.equal(r.lateMinutes(null, '2027-03-10T08:00:00Z'), null);
  assert.equal(r.lateText(200), '3 saat 20 dakika geç');
  assert.equal(r.lateText(45), '45 dakika geç');
  assert.equal(r.lateText(60 * 24 * 2 + 75), '2 gün 1 saat geç');
});

test('fuel: only less fuel back than out gives a hint', () => {
  assert.equal(r.fuelShortText(8, 4), 'Teslimde dolu, dönüşte 1/2.');
  assert.equal(r.fuelShortText(4, 4), null);
  assert.equal(r.fuelShortText(4, 8), null);
  assert.equal(r.fuelShortText(null, 4), null);
});

test('customer stage: Araçta after the pickup, Tamamlandı after the return record', () => {
  assert.equal(r.rentalStageLabel({ status: 'CONFIRMED', pickedUpAt: null, returnRecorded: false }), null);
  assert.equal(r.rentalStageLabel({ status: 'CONFIRMED', pickedUpAt: '2027-03-01T10:00:00Z', returnRecorded: false }), 'Araçta');
  assert.equal(r.rentalStageLabel({ status: 'CONFIRMED', pickedUpAt: '2027-03-01T10:00:00Z', returnRecorded: true }), 'Tamamlandı');
  assert.equal(r.rentalStageLabel({ status: 'CANCELLED', pickedUpAt: null, returnRecorded: false }), null);
});

test('deposit sentence says what the code does, and it is the server text', async () => {
  assert.equal(r.DEPOSIT_NOTICE, 'Depozitoyu kiralama firması teslimde alır. Waylo depozitoyu tutmaz ve ek tutarları tahsil etmez.');
  const java = await readFile(new URL('../../car-rental-service/src/main/java/com/waylo/carrentalservice/service/RentalReturnService.java', import.meta.url), 'utf8');
  assert.ok(java.includes(`"${r.DEPOSIT_NOTICE}"`));
  assert.equal(r.returnErrorText('PICKUP_PHOTOS_CLOSED'), 'Dönüş kaydedildi, teslim fotoğrafı eklenemez.');
});

test('English through t()', async () => {
  const { translate } = await loadLib('i18n.ts');
  const en = JSON.parse(await readFile(new URL('../src/locales/en.json', import.meta.url), 'utf8'));
  const t = (s, v) => translate(en, 'en', s, v);
  assert.equal(r.lateText(200, t), '3 hours 20 minutes late');
  assert.equal(r.lateText(1, t), '1 minute late');
  assert.equal(r.fuelShortText(8, 4, t), 'full tank at pick-up, 1/2 at return.');
  assert.equal(t(r.DEPOSIT_NOTICE), 'The rental company takes the deposit at pick-up. Waylo does not hold the deposit and does not collect the extra amounts.');
  for (const k of ['Araçta', 'Tamamlandı', 'Teslimde', 'Dönüşte']) assert.ok(en[k], k);
});

test('the app keeps the same helpers', async () => {
  const web = await readFile(new URL('../src/lib/car-return.ts', import.meta.url), 'utf8');
  const app = await readFile(new URL('../../mobile/src/features/orders/car-return.ts', import.meta.url), 'utf8');
  const lane2 = (s) => s.slice(s.indexOf('// ---- car return lane 2'));
  assert.equal(lane2(web), lane2(app));
});

test('z2: deposit after the return tells what goes back to the customer', () => {
  const fmt = n => `₺${n}`;
  assert.equal(r.depositAfterReturnText(5000, 1800, fmt), '₺5000 depozito, ₺1800 kesinti, ₺3200 müşteriye kalır.');
  assert.match(r.depositAfterReturnText(5000, 0, fmt), /tamamı müşteriye iade edilir/);
  assert.match(r.depositAfterReturnText(1000, 1800, fmt), /₺800 aşıyor/);
  assert.equal(r.depositAfterReturnText(null, 100, fmt), null);
  assert.doesNotMatch(r.RETURN_SAVED_MONEY_TEXT, /Ödemeniz açılıyor/);
});

test('s2-3: Kiralamalar takes the money words of Kazançlar from payment, by order id', () => {
  const esc = { HELD: 'Bekletiliyor', RELEASED: 'Serbest bırakıldı', REFUNDED: 'İade edildi' };
  const m = r.carPaymentLabels([
    { vertical: 'CAR', escrowState: 'HELD', orderId: 'ef3c41d0' },
    { vertical: 'CAR', escrowState: 'RELEASED', orderId: '325bc87c' },
    { vertical: 'HOTEL', escrowState: 'RELEASED', orderId: 'h1' },
    { vertical: 'CAR', escrowState: 'HELD', orderId: null },
  ], esc);
  assert.deepEqual(m, { ef3c41d0: 'Ödeme araç dönüşüne kadar bekler', '325bc87c': 'Serbest bırakıldı' });
  assert.equal(r.earningStateLabel('HOTEL', 'HELD', esc), 'Bekletiliyor');
  assert.equal(r.yearAgo('2027-01-01'), '2026-01-01');
});
