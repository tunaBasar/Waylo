import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/tour-manifest.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const m = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const row = { name: 'Ali Kaya', age: 9, identityType: 'TCKN', identityNumber: '12345678901', identity: '*******8901', nationality: 'TR',
  birthDate: '2017-05-02', guardian: 'Ayşe Kaya +905321112233', contactPhone: '+905321112233', contactEmail: 'a@b.tr', singleRooms: 0, orderId: '8d6fb3f9-1111' };

test('screen masks the number, the CSV has it in full with guardian, room and buyer phone', () => {
  assert.equal(m.maskNumber('12345678901'), '*******8901');
  const csv = m.tourManifestCsv([row]);
  assert.ok(csv.startsWith('\uFEFFGrup,Ad Soyad,Yaş,'));
  assert.equal(csv.split('\r\n')[1], ",Ali Kaya,9,02.05.2017,T.C. kimlik,12345678901,TR,,Ayşe Kaya +905321112233,Çift kişilik oda,'+905321112233,a@b.tr,#8d6fb3f9");
  assert.equal(m.roomText(2), '2 tek kişilik oda');
});

test('a name starting with = cannot run as a formula', () => {
  assert.match(m.tourManifestCsv([{ ...row, name: '=cmd()' }]), /\r\n,'=cmd\(\),/);
});

test('the departure page prints, downloads and masks with Göster', async () => {
  const page = await readFile(new URL('../src/app/partner/tour/[id]/departures/[depId]/page.tsx', import.meta.url), 'utf8');
  for (const s of ['window.print()', 'CSV indir', "'Göster'", 'maskNumber(r.identityNumber)']) assert.ok(page.includes(s), s);
});

test('z3: who booked together, own phone of each adult and the room per person', () => {
  const fam = [
    { ...row, name: 'Ayşe Demir', age: 40, phone: '+905321112233', group: 1, singleRoom: false },
    { ...row, name: 'Zeynep Demir', age: 9, phone: null, group: 1, singleRoom: false },
    { ...row, name: 'Can Ak', age: 50, phone: null, group: 2, singleRooms: 1, singleRoom: true },
    { ...row, name: 'Deniz Ak', age: 48, phone: null, group: 3, singleRooms: 1, singleRoom: null },
  ];
  const sizes = m.groupSizes(fam);
  assert.equal(m.groupText(1, sizes), 'Grup 1 · 2 kişi');
  assert.equal(m.personRoomText(fam[0], 2), 'Çift kişilik oda, grubuyla');
  assert.equal(m.personRoomText(fam[2], 1), 'Tek kişilik oda');
  assert.equal(m.personRoomText(fam[3], 1), 'Grupta 1 tek kişilik oda (kişi yazılmadı)');
  assert.deepEqual(m.callPhone(fam[0]), { phone: '+905321112233', own: true });
  assert.deepEqual(m.callPhone(fam[2]), { phone: '+905321112233', own: false });
  const line = m.tourManifestCsv(fam).split('\r\n')[1];
  assert.ok(line.startsWith('Grup 1 · 2 kişi,Ayşe Demir,40,'), line);
  assert.ok(line.includes(",'+905321112233,Ayşe Kaya"), line);
});

test('sharing a file only where the browser can', () => {
  assert.equal(m.manifestShareFile('a', 'abcdefgh-1', undefined), null);
  assert.equal(m.manifestShareFile('a', 'abcdefgh-1', {}), null);
  const f = m.manifestShareFile('a', 'abcdefgh-1', { canShare: () => true });
  assert.equal(f.name, 'katilimci-listesi-abcdefgh.csv');
});
