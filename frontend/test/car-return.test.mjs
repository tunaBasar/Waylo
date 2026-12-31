import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/car-return.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const r = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const now = new Date('2027-03-10T12:00:00Z');
const base = { returnedAt: '2027-03-10T11:30:00Z', condition: 'NO_DAMAGE', note: '', photoCount: 0, pickupOdometer: '', returnOdometer: '', charges: [] };

test('fuel steps in eighths', () => {
  assert.deepEqual([0, 1, 2, 4, 6, 8].map(r.fuelLabel), ['Boş', '1/8', '1/4', '1/2', '3/4', 'Dolu']);
  assert.equal(r.fuelLabel(9), '');
  assert.equal(r.fuelLabel(null), '');
});

test('km over the allowance and its fee', () => {
  assert.deepEqual(r.kmSummary(1000, 1750, 600), { driven: 750, extra: 150 });
  assert.deepEqual(r.kmSummary(1000, 1500, 600), { driven: 500, extra: 0 });
  assert.deepEqual(r.kmSummary(1000, 1500, null), { driven: 500, extra: 0 });
  assert.equal(r.kmSummary(null, 1500, 600), null);
  assert.equal(r.extraKmAmount(150, 4.5), 675);
  assert.equal(r.extraKmAmount(3, 0.1), 0.3);
  assert.equal(r.extraKmAmount(0, 4.5), 0);
});

test('return time and condition are required, damage needs note and photo', () => {
  assert.deepEqual(r.returnFormErrors(base, now), {});
  const e = r.returnFormErrors({ ...base, returnedAt: '', condition: '' }, now);
  assert.equal(e.returnedAt, 'Dönüş zamanını girin.');
  assert.equal(e.condition, 'Aracın durumunu seçin.');
  const d = r.returnFormErrors({ ...base, condition: 'DAMAGE' }, now);
  assert.equal(d.note, 'Hasarı açıklayın.');
  assert.equal(d.photos, 'Hasar için en az bir fotoğraf ekleyin.');
  assert.deepEqual(r.returnFormErrors({ ...base, condition: 'DAMAGE', note: 'Çizik', photoCount: 1 }, now), {});
  assert.equal(r.returnFormErrors({ ...base, photoCount: 9 }, now).photos, 'En fazla 8 fotoğraf ekleyebilirsiniz.');
  assert.equal(r.returnFormErrors({ ...base, returnedAt: '2027-03-10T13:00:00Z' }, now).returnedAt, 'Dönüş zamanı ileri bir tarih olamaz.');
});

test('odometer and charges', () => {
  assert.equal(r.returnFormErrors({ ...base, pickupOdometer: '2000', returnOdometer: '1000' }, now).returnOdometer,
    'Dönüş kilometresi teslim kilometresinden küçük olamaz.');
  const e = r.returnFormErrors({ ...base, charges: [{ type: 'OTHER', amount: '0', note: '' }, { type: '', amount: '10,5', note: '' }] }, now);
  assert.equal(e['charges.0.amount'], "Ek tutar 0'dan büyük olmalı.");
  assert.equal(e['charges.0.note'], 'Diğer ek tutar için açıklama yazın.');
  assert.equal(e['charges.1.type'], 'Ek tutarın türünü seçin.');
  assert.equal(e['charges.1.amount'], undefined);
  assert.equal(r.chargesTotal([{ type: 'KM', amount: 0.1 }, { type: 'FUEL', amount: 0.2 }]), 0.3);
});

test('tabs, labels and the 24 hour correction window', () => {
  assert.deepEqual(r.RETURN_TABS.map(t => t.label), ['Teslim edilecek', 'Kirada', 'Dönüş onayı bekliyor', 'Tamamlanan']);
  assert.equal(r.MONEY_LABEL.HELD_UNTIL_RETURN, 'Araç dönünce açılır');
  assert.equal(r.MONEY_LABEL.RELEASING, 'Para açılıyor');
  assert.equal(r.CHARGES_NOTICE, 'Bu tutarları Waylo tahsil etmez, depozitonuzdan firma düşer.');
  assert.equal(r.correctable({ current: { correctableUntil: '2027-03-10T13:00:00Z' } }, now), true);
  assert.equal(r.correctable({ current: { correctableUntil: '2027-03-10T11:00:00Z' } }, now), false);
  assert.equal(r.correctable(null, now), false);
  assert.equal(r.returnErrorText('RENTAL_PICKED_UP'), 'Araç teslim alındı, kiralama iptal edilemez.');
});
