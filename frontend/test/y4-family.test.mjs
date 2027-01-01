import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// y4 (Nazlı, nine people in three rooms): the per person line of an order divides by everybody, not by one room.
async function load(rel) {
  const source = await readFile(new URL(rel, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

test('orderPeople: one item, split rooms, hotel plus bus, babies, two stays', async () => {
  for (const rel of ['../src/lib/per-person.ts', '../../mobile/src/features/perPerson.ts']) {
    const { orderPeople, perPersonText } = await load(rel);
    const room = (adults, childrenCount = 0) => ({ vertical: 'HOTEL', hotelId: 'h1', checkIn: '2027-07-01', adults, childrenCount });
    assert.equal(orderPeople([room(2, 1)]), 3);
    assert.equal(orderPeople([room(3), room(2, 1), room(2, 1)]), 9);
    assert.equal(orderPeople([room(3), room(2, 1), room(2, 1), { vertical: 'BUS', quantity: 9 }]), 9);
    assert.equal(orderPeople([room(3), room(2, 1), { vertical: 'BUS', quantity: 9 }]), null, 'rooms for 6 and 9 seats: no line');
    assert.equal(orderPeople([room(2, 2)]), 4, 'a baby is a guest of the room');
    assert.equal(orderPeople([room(3), { ...room(3), hotelId: 'h2', checkIn: '2027-07-04' }]), 3, 'two hotels after each other');
    assert.equal(perPersonText(27960, orderPeople([room(3), room(3), room(3)]), 'TRY'), 'kişi başı yaklaşık ₺3.107');
  }
});

test('per person twins are the same file', async () => {
  assert.equal(await readFile(new URL('../src/lib/per-person.ts', import.meta.url), 'utf8'),
    await readFile(new URL('../../mobile/src/features/perPerson.ts', import.meta.url), 'utf8'));
});

test('split rooms: number and guest on the one room cancel, nothing for a single hotel', async () => {
  for (const rel of ['../src/lib/item-cancel.ts', '../../mobile/src/features/orders/itemCancel.ts']) {
    const { splitRoomOf, roomCancelTexts } = await load(rel);
    const r = (id, first) => ({ id, vertical: 'HOTEL', hotelId: 'h1', checkIn: '2027-02-12', guestFirstName: first, guestLastName: 'Yılmaz' });
    const rooms = [r('a', 'Nazlı'), r('b', 'Mehmet'), r('c', 'Ayşe')];
    assert.deepEqual(splitRoomOf(rooms, { id: 'b' }), { number: 2, guest: 'Mehmet Yılmaz' });
    assert.equal(roomCancelTexts(splitRoomOf(rooms, { id: 'b' })).label, 'Odayı iptal et: 2. oda, Mehmet Yılmaz');
    assert.deepEqual(splitRoomOf([r('a', 'Nazlı'), r('b', 'Nazlı')], { id: 'b' }), { number: 2, guest: null }, 'same lead: number only');
    assert.equal(splitRoomOf([r('a', 'Nazlı'), { id: 'x', vertical: 'BUS' }], { id: 'a' }), null);
  }
});

test('cars: nine people and 7 seats need two cars, twins the same', async () => {
  const { carSplit, carSplitText } = await load('../src/lib/car-group.ts');
  assert.deepEqual(carSplit(9, [5, 7, 5]), { cars: 2, largest: 7, perCar: [7, 2] });
  assert.equal(carSplit(5, [5, 7]), null);
  assert.equal(carSplit(9, []), null);
  assert.match(carSplitText(9, [7]), /Bu grup için 2 araç gerekir: 7 \+ 2 kişi/);
  const web = await readFile(new URL('../src/lib/car-group.ts', import.meta.url), 'utf8');
  const app = await readFile(new URL('../../mobile/src/features/car/carGroup.ts', import.meta.url), 'utf8');
  assert.equal(web.split('\n').slice(3).join('\n'), app.split('\n').slice(3).join('\n'));
});
