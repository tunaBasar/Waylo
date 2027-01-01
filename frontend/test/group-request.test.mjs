import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function load() {
  const source = await readFile(new URL('../src/lib/group-request.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

const FORM = {
  organizationKind: 'SCHOOL', organizationName: ' Atatürk  Lisesi ', needs: ['BUS', 'TOUR'], origin: '', destination: 'İzmir',
  startDate: '2027-04-10', endDate: '2027-04-14', flexibility: 'EXACT', adults: '40', childrenAges: '8, 12', wheelchairUsers: '1',
  specialNeeds: '', rooms: '', budget: '', note: '', contactName: 'Ayşe Yılmaz', contactPhone: '0532 111 22 33', contactEmail: 'Ayse@Okul.k12.tr',
};

test('a valid group form gives the server body', async () => {
  const { validateGroupForm } = await load();
  const { body, errors } = validateGroupForm(FORM, '2026-12-31');
  assert.deepEqual(errors, {});
  assert.equal(body.organizationName, 'Atatürk Lisesi');
  assert.deepEqual(body.childrenAges, [8, 12]);
  assert.equal(body.contactPhone, '05321112233');
  assert.equal(body.contactEmail, 'ayse@okul.k12.tr');
  assert.equal(body.origin, null);
  assert.equal(body.rooms, null);
});

test('wrong fields are named like the server', async () => {
  const { validateGroupForm, parseChildAges } = await load();
  const { body, errors } = validateGroupForm({ ...FORM, needs: [], startDate: '2026-12-30', childrenAges: '8, 18', wheelchairUsers: '99' }, '2026-12-31');
  assert.equal(body, null);
  assert.ok(errors.needs && errors.startDate && errors.childrenAges);
  assert.deepEqual(parseChildAges(''), []);
  assert.equal(parseChildAges('3 x'), null);
});

test('offer totals are exact in kuruş with VAT included unit prices', async () => {
  const { offerTotalKurus, toKurus, formatKurus, validateOffer } = await load();
  assert.equal(toKurus('1.250,50'), 125050);
  assert.equal(toKurus('9800.5'), 980050);
  assert.equal(toKurus('1,234'), null);
  const lines = [{ description: 'Otobüs', quantity: '42', unitPrice: '1250', vatRate: '20' },
    { description: 'Otel', quantity: '20', unitPrice: '9800,50', vatRate: '10' }];
  assert.equal(offerTotalKurus(lines), 24851000);
  assert.equal(formatKurus(24851000), '248.510,00 TL');
  const ok = validateOffer(lines, '2027-01-10', '', '2026-12-31');
  assert.equal(ok.error, null);
  assert.equal(ok.body.lines[1].unitPrice, '9800.50');
  assert.match(validateOffer(lines, '2026-12-30', '', '2026-12-31').error, /Geçerlilik/);
});

test('answer and upload rules', async () => {
  const { canAnswerOffer, canUploadPassengers, isWaiting, istanbulToday } = await load();
  const offer = { status: 'SENT', expired: false };
  assert.equal(canAnswerOffer({ status: 'OFFERED', offer }), true);
  assert.equal(canAnswerOffer({ status: 'OFFERED', offer: { ...offer, expired: true } }), false);
  assert.equal(canAnswerOffer({ status: 'ACCEPTED', offer: { ...offer, status: 'ACCEPTED' } }), false);
  assert.equal(canUploadPassengers({ status: 'ACCEPTED' }), true);
  assert.equal(isWaiting('IN_REVIEW'), true);
  assert.equal(isWaiting('OFFERED'), false);
  assert.equal(istanbulToday(new Date('2026-12-31T21:30:00Z')), '2027-01-01');
});

test('an offer past its validity reads as expired before the job flips it', async () => {
  const { shownStatus } = await load();
  assert.equal(shownStatus({ status: 'OFFERED', offer: { expired: true } }), 'EXPIRED');
  assert.equal(shownStatus({ status: 'OFFERED', offer: { expired: false } }), 'OFFERED');
  assert.equal(shownStatus({ status: 'ACCEPTED', offer: { expired: true } }), 'ACCEPTED');
  assert.equal(shownStatus({ status: 'NEW', offer: null }), 'NEW');
});

test('D151 rooms, request number and the people line', async () => {
  const g = await load('../src/lib/group-request.ts');
  const list = [{ room: '1', n: 'a' }, { room: null, n: 'b' }, { room: 'Mavi', n: 'c' }, { room: 'mavi', n: 'd' }, { room: '1', n: 'e' }];
  const { rooms, noRoom } = g.roomGroups(list);
  assert.deepEqual(rooms.map(r => [r.room, r.people.map(p => p.n)]), [['1', ['a', 'e']], ['Mavi', ['c', 'd']]]);
  assert.deepEqual(noRoom.map(p => p.n), ['b']);
  assert.equal(g.requestCode('2864840b-1111-2222-3333-444455556666'), '#2864840b');
  assert.deepEqual(g.peopleMismatch(44, 43), { offered: 44, listed: 43 });
  assert.equal(g.peopleMismatch(44, 44), null);
  assert.equal(g.peopleMismatch(44, 0), null);
  assert.ok(g.MONEY_MISMATCH_TEXT.includes('Tutar kendiliğinden değişmez'));
});
