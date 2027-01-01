import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/hotel-amenities.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const m = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
const sql = await readFile(new URL('../../hotel-service/src/main/resources/db/migration/V24__amenities.sql', import.meta.url), 'utf8')
  + await readFile(new URL('../../hotel-service/src/main/resources/db/migration/V27__accessible_room_facts.sql', import.meta.url), 'utf8');
const mobile = await readFile(new URL('../../mobile/src/features/hotels/amenities.ts', import.meta.url), 'utf8');

const body = s => s.split('\n').filter(l => !l.startsWith('//')).join('\n');

test('the catalogue is the one of V24 and V27 (code, group, level, Turkish name, order)', () => {
  const rows = [...sql.matchAll(/\('([a-z0-9_]+)',\s*'([A-Z_]+)',\s*'(HOTEL|ROOM)',\s*'((?:[^']|'')+)',\s*'(?:[^']|'')+',\s*(\d+)\)/g)]
    .sort((x, y) => Number(x[5]) - Number(y[5]))
    .map(r => ({ code: r[1], group: r[2], level: r[3], label: r[4].replace(/''/g, "'") }));
  assert.equal(rows.length, 47);
  assert.deepEqual(m.AMENITIES, rows);
  // English names come from the catalogue (V24 name_en), never a second translation.
  const en = JSON.parse(readFileSync(new URL('../src/locales/en.json', import.meta.url), 'utf8'));
  for (const r of sql.matchAll(/\('[a-z0-9_]+',\s*'[A-Z_]+',\s*'(?:HOTEL|ROOM)',\s*'((?:[^']|'')+)',\s*'((?:[^']|'')+)',\s*\d+\)/g)) {
    assert.equal(en[r[1].replace(/''/g, "'")], r[2].replace(/''/g, "'"), r[1]);
  }
});

test('web and app helpers are twins', () => {
  assert.equal(body(mobile), body(source));
});

test('address: unknown codes are dropped, comma or repeated, catalogue order, no duplicates', () => {
  assert.deepEqual(m.parseAmenityParam('sea_view,free_wifi,jacuzzi_on_mars,free_wifi'), ['free_wifi', 'sea_view']);
  assert.deepEqual(m.parseAmenityParam(['spa', ' ramp ', null, '']), ['spa', 'ramp']);
  assert.deepEqual(m.parseAmenityParam(null), []);
  assert.equal(m.amenityParam(['ramp', 'x', 'free_wifi']), 'free_wifi,ramp');
  assert.equal(m.amenityParam([]), '');
  assert.deepEqual(m.toggleAmenity(['spa'], 'free_wifi'), ['free_wifi', 'spa']);
  assert.deepEqual(m.toggleAmenity(['spa', 'free_wifi'], 'spa'), ['free_wifi']);
  assert.equal(m.amenityButtonText([]), 'Olanaklar');
  assert.equal(m.amenityButtonText(['spa', 'ramp']), 'Olanaklar (2)');
});

const data = (over = {}) => ({
  hotelCodes: [], roomTypes: [], access: { accessibleRooms: null, narrowestDoorCm: null, entranceSteps: null },
  accessibilityEntered: false, ...over,
});

test('accessibility block: nothing entered means null, never guessed from other amenities', async () => {
  assert.equal(m.accessibilityBlock(data({ hotelCodes: ['free_wifi', 'parking'] })), null);
  const en = JSON.parse(await readFile(new URL('../src/locales/en.json', import.meta.url), 'utf8'));
  assert.equal(en['Bu otel erişilebilirlik bilgisi girmedi.'], 'This hotel has not entered accessibility information.');
});

test('accessibility block: numbers, hotel codes and room codes as entered', () => {
  const b = m.accessibilityBlock(data({
    accessibilityEntered: true, hotelCodes: ['elevator', 'free_wifi', 'ramp'],
    access: { accessibleRooms: 2, narrowestDoorCm: 85, entranceSteps: 0 },
    roomTypes: [{ roomTypeId: 'r1', name: 'Engelli Oda', codes: ['accessible_room', 'bathtub'] }, { roomTypeId: 'r2', name: 'Standart', codes: ['balcony'] }],
  }));
  assert.deepEqual(b.lines, ['Engelli odası sayısı: 2', 'En dar kapı genişliği: 85 cm', 'Girişte basamak yok', 'Rampa', 'Asansör']);
  assert.deepEqual(b.rooms, [{ name: 'Engelli Oda', items: ['Engelli odası'] }]);
  assert.deepEqual(m.accessibilityBlock(data({ accessibilityEntered: true, access: { accessibleRooms: null, narrowestDoorCm: null, entranceSteps: 3 } })).lines,
    ['Girişte 3 basamak var']);
  assert.equal(b.missing, null);
});

test('accessibility block names the facts the hotel left open (live run 5.3)', () => {
  const b = m.accessibilityBlock(data({ accessibilityEntered: true, hotelCodes: ['elevator'], access: { accessibleRooms: null, narrowestDoorCm: null, entranceSteps: 3 } }));
  assert.equal(b.missing, 'Otel şu bilgileri girmedi: engelli odası sayısı, kapı genişliği.');
});

test('amenity block: groups without accessibility, rooms with their own codes', () => {
  const b = m.amenityBlock(data({
    hotelCodes: ['thermal_spa', 'free_wifi', 'elevator'],
    roomTypes: [{ roomTypeId: 'r1', name: 'Deniz Oda', codes: ['sea_view', 'accessible_room'] }, { roomTypeId: 'r2', name: 'Boş', codes: [] }],
  }));
  assert.deepEqual(b.groups, [{ label: 'Genel', items: ['Ücretsiz Wi-Fi'] }, { label: 'Havuz ve sağlık', items: ['Kaplıca (termal)'] }]);
  assert.deepEqual(b.rooms, [{ name: 'Deniz Oda', items: ['Deniz manzarası'] }]);
});

test('partner form: empty numbers are "not entered", bad numbers stay in the form, levels kept apart', () => {
  const f = m.amenityFormOf(data({ hotelCodes: ['spa'], roomTypes: [{ roomTypeId: 'r1', name: 'A', codes: ['balcony'] }], access: { accessibleRooms: 0, narrowestDoorCm: null, entranceSteps: null } }));
  assert.equal(f.accessibleRooms, '0');
  assert.deepEqual(m.amenityFormErrors(f), {});
  assert.deepEqual(Object.keys(m.amenityFormErrors({ ...f, narrowestDoorCm: '20', entranceSteps: '1.5' })), ['narrowestDoorCm', 'entranceSteps']);
  assert.deepEqual(m.amenityRequest({ ...f, hotelCodes: ['spa', 'balcony'], roomCodes: { r1: ['balcony', 'spa'] } }), {
    hotelCodes: ['spa'], roomTypes: [{ roomTypeId: 'r1', codes: ['balcony'] }], accessibleRooms: 0, narrowestDoorCm: null, entranceSteps: null,
  });
});

const groups = [{ roomTypeId: 'std' }, { roomTypeId: 'acc' }, { roomTypeId: 'fam' }];
const codes = { std: ['air_conditioning'], acc: ['accessible_room', 'grab_bar_bathroom'], fam: ['family_room', 'accessible_room'] };
const id = g => g.roomTypeId;

test('room split: none, some and all room types match; the label is the chosen room amenities', () => {
  const none = m.splitRoomsByAmenities(groups, ['sea_view'], codes, id);
  assert.deepEqual([none.matching.map(id), none.others.map(id)], [[], ['std', 'acc', 'fam']]);
  const some = m.splitRoomsByAmenities(groups, ['accessible_room', 'free_wifi'], codes, id);
  assert.deepEqual([some.matching.map(id), some.others.map(id)], [['acc', 'fam'], ['std']]);
  assert.equal(some.label, 'Engelli odası');
  const both = m.splitRoomsByAmenities(groups, ['grab_bar_bathroom', 'accessible_room'], codes, id);
  assert.deepEqual(both.matching.map(id), ['acc']);
  const all = m.splitRoomsByAmenities(groups.slice(1), ['accessible_room'], codes, id);
  assert.deepEqual([all.matching.map(id), all.others], [['acc', 'fam'], []]);
});

test('room split: only hotel amenities chosen or a room type without data never counts as matching by guess', () => {
  const hotelOnly = m.splitRoomsByAmenities(groups, ['free_wifi'], codes, id);
  assert.deepEqual([hotelOnly.matching.map(id), hotelOnly.others, hotelOnly.label], [['std', 'acc', 'fam'], [], '']);
  const unknown = m.splitRoomsByAmenities([{ roomTypeId: 'new' }], ['balcony'], codes, id);
  assert.deepEqual(unknown.others.map(id), ['new']);
  assert.equal(m.amenityHintText(['accessible_room', 'free_wifi', 'bogus']), 'Seçtiğiniz olanaklar: Ücretsiz Wi-Fi, Engelli odası');
  assert.equal(m.amenityHintText([]), '');
});

test('offersForAmenities: the from-price belongs to a room with the chosen room amenity (live run 5.2)', () => {
  const d = data({ roomTypes: [{ roomTypeId: 'std', name: 'Standart', codes: [] }, { roomTypeId: 'view', name: 'Deniz', codes: ['accessible_room'] }] });
  const offers = [{ roomTypeId: 'std', p: 100 }, { roomTypeId: 'view', p: 130 }];
  assert.deepEqual(m.offersForAmenities(offers, ['accessible_room'], d).map(o => o.roomTypeId), ['view']);
  assert.equal(m.offersForAmenities(offers, ['elevator'], d).length, 2);
  assert.equal(m.offersForAmenities(offers, ['accessible_room'], null).length, 2);
});
