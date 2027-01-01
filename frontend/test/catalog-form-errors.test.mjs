import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

let n = 0;
async function load() {
  const source = await readFile(new URL('../src/lib/catalog-form-errors.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}#${n++}`);
}
const m = await load();
const err = (status, code, message) => ({ status, code, message });

test('room type: the occupancy rule names both numbers and points at the capacity field', () => {
  const p = m.catalogFormError('room', err(422, 'OCCUPANCY_RULE', 'maxOccupancy must be between maxAdults (2) and maxAdults + maxChildren (3)'), 'Oluşturulamadı.');
  assert.equal(p.field, 'maxOccupancy');
  assert.equal(p.text, 'Maksimum kapasite en az 2 (yetişkin sayısı) ve en fazla 3 (yetişkin ve çocuk toplamı) olmalı.');
});

test('a code that is already used points at the code field (room type and rate plan)', () => {
  for (const [kind, what] of [['room', 'RoomType'], ['rate', 'RatePlan']]) {
    const p = m.catalogFormError(kind, err(409, 'CONFLICT', `${what} already exists with code: 'STD'`), 'x');
    assert.deepEqual(p, { text: 'Bu kod bu otelde zaten kullanılıyor. Başka bir kod seçin.', field: 'code' });
  }
});

test('validation answers read as Turkish sentences and name their field', () => {
  assert.deepEqual(m.catalogFormError('room', err(400, 'VALIDATION_ERROR', 'maxAdults: Max adults must be at least 1'), 'x'), { text: 'Yetişkin sayısı 1 ile 20 arasında olmalı.', field: 'maxAdults' });
  assert.deepEqual(m.catalogFormError('room', err(400, 'VALIDATION_ERROR', 'sizeSqm: Size sqm must be between 1 and 2000'), 'x'), { text: 'Boyut 1 ile 2000 m2 arasında olmalı.', field: 'sizeSqm' });
  assert.deepEqual(m.catalogFormError('room', err(400, 'VALIDATION_ERROR', 'name: Name is required'), 'x'), { text: 'Oda adı gerekli.', field: 'name' });
  assert.deepEqual(m.catalogFormError('rate', err(400, 'VALIDATION_ERROR', 'name: Name must be at most 120 characters'), 'x'), { text: 'Ad en fazla 120 karakter olabilir.', field: 'name' });
  assert.deepEqual(m.catalogFormError('rate', err(400, 'VALIDATION_ERROR', 'code: Code must be 2-30 uppercase alphanumeric or underscore characters'), 'x'), { text: 'Kod: A-Z, 0-9 ve _ kullanın (2-30 karakter).', field: 'code' });
  assert.deepEqual(m.catalogFormError('rate', err(400, 'VALIDATION_ERROR', 'freeCancellationDaysBefore: Free cancellation days must be between 0 and 365'), 'x'), { text: 'Ücretsiz iptal günü 0 ile 365 arasında olmalı.', field: 'freeCancellationDaysBefore' });
});

test('rate plan cancellation rule and the limits', () => {
  assert.deepEqual(m.catalogFormError('rate', err(422, 'CANCELLATION_RULE', 'Free cancellation requires freeCancellationDaysBefore between 0 and 365'), 'x'), { text: 'Ücretsiz iptal günü 0 ile 365 arasında olmalı.', field: 'freeCancellationDaysBefore' });
  assert.equal(m.catalogFormError('rate', err(422, 'CANCELLATION_RULE', 'NON_REFUNDABLE cancellation policy requires freeCancellationDaysBefore to be null'), 'x').text, 'İade edilmez planda ücretsiz iptal günü boş olmalı.');
  assert.equal(m.catalogFormError('room', err(422, 'LIMIT_REACHED', 'Maximum of 50 room types per hotel reached'), 'x').text, 'Bir otelde en fazla 50 oda tipi tanımlanabilir.');
  assert.equal(m.catalogFormError('rate', err(422, 'LIMIT_REACHED', 'Maximum of 50 rate plans per hotel reached'), 'x').text, 'Bir otelde en fazla 50 fiyat seçeneği tanımlanabilir.');
});

test('permission and unknown errors: never the English server text', () => {
  assert.equal(m.catalogFormError('room', err(403, 'ACCESS_DENIED', 'Forbidden'), 'x').text, 'Bu işlem için yetkiniz yok.');
  assert.deepEqual(m.catalogFormError('room', err(500, 'INTERNAL', 'Something English broke'), 'Oluşturulamadı. Lütfen tekrar deneyin.'), { text: 'Oluşturulamadı. Lütfen tekrar deneyin.', field: null });
  assert.deepEqual(m.catalogFormError('room', null, 'Yedek.'), { text: 'Yedek.', field: null });
});
