import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function load(path) {
  const src = await readFile(new URL(path, import.meta.url), 'utf8');
  const js = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
}
const B = await load('../src/lib/bus-boarding-rules.ts');
const read = p => readFile(new URL(`../src/${p}`, import.meta.url), 'utf8');

const row = (id, o = {}) => ({ ticketId: id, bookingId: 'b1', seatNo: 1, passengerName: 'Ayşe', boardingStop: 'Ankara',
  alightingStop: 'İstanbul', boardingAt: null, boardedAt: null, open: true, ...o });
const list = rows => ({ tripId: 't', code: 'T1', departureAt: '2027-01-01T10:00:00', tripStatus: 'PUBLISHED', passengers: rows.length,
  boarded: rows.filter(r => r.boardedAt).length, rows });

test('"12 yolcunun 9\'u bindi" with the right Turkish suffix', () => {
  assert.equal(B.boardedText(9, 12), "12 yolcunun 9'u bindi");
  assert.equal(B.boardedText(1, 3), "3 yolcunun 1'i bindi");
  assert.equal(B.boardedText(2, 3), "3 yolcunun 2'si bindi");
  assert.equal(B.boardedText(6, 40), "40 yolcunun 6'sı bindi");
  assert.equal(B.boardedText(40, 46), "46 yolcunun 40'ı bindi");
  assert.equal(B.boardedText(10, 46), "46 yolcunun 10'u bindi");
  assert.equal(B.boardedText(0, 12), '12 yolcudan henüz kimse binmedi');
  assert.equal(B.boardedText(12, 12), '12 yolcunun hepsi bindi');
  assert.equal(B.boardedText(0, 0), 'Bu seferde yolcu yok.');
});

test('a tick waiting for the server stays on the row, a failed one says so and is kept', () => {
  const r = row('a');
  let pending = { a: { boarded: true, failed: false } };
  assert.deepEqual(B.rowState(r, pending), { boarded: true, saving: true, failed: false, label: 'Bindi', canTap: true, noShow: false });
  pending = B.markFailed(pending, ['a'], true);
  assert.deepEqual(B.rowState(r, pending), { boarded: true, saving: false, failed: true, label: 'Bindi', canTap: true, noShow: false });
  assert.equal(B.countWithPending(list([r, row('b')]), pending).boarded, 1);
  assert.equal(B.NOT_SAVED_TEXT, 'Kaydedilmedi, yeniden deneyin.');
  const saved = B.applySaved(list([r]), [row('a', { boardedAt: '2027-01-01T09:55:00Z' })], pending);
  assert.deepEqual(saved.pending, {});
  assert.equal(saved.list.boarded, 1);
});

test('after the window an unticked passenger reads Binmedi and cannot be tapped', () => {
  assert.deepEqual(B.rowState(row('a', { open: false }), {}), { boarded: false, saving: false, failed: false, label: 'Binmedi', canTap: false, noShow: false });
  assert.equal(B.rowState(row('a', { open: false, boardedAt: 'x' }), {}).label, 'Bindi');
  assert.match(B.INFO_ONLY_TEXT, /ödemeyi, iadeyi ve hak edişi etkilemez/);
});

test('scan answers: one passenger ticked, several open the booking, a failed call says so', () => {
  assert.equal(B.busScanText({ bookingId: 'b', tripId: 't', passengers: 1, boarded: 1, recorded: true }).text, 'Yolcu bindi olarak işaretlendi.');
  const many = B.busScanText({ bookingId: 'b', tripId: 't', passengers: 3, boarded: 0, recorded: true });
  assert.equal(many.link, 'Yolcuları işaretle');
  assert.equal(B.busScanText({ bookingId: 'b', tripId: null, passengers: 0, boarded: 0, recorded: false }).text,
    'Biniş kaydedilmedi, listeden işaretleyin.');
});

test('staff: the boarding page asks only the boarding endpoints, the scan result only links', async () => {
  const page = await read('app/partner/bus/boarding/page.tsx');
  assert.doesNotMatch(page, /partnerBusApi|manifest|api\.(get|post|put)/);
  const calls = [...page.matchAll(/boardingApi\.(\w+)/g)].map(m => m[1]);
  assert.deepEqual([...new Set(calls)].sort(), ['booking', 'list', 'state', 'trips']);
  assert.doesNotMatch(await read('components/partner/BusScanResult.tsx'), /api\./);
});

test('page: big buttons, Hepsi bindi for one booking, retry, menu entry and scan link', async () => {
  const page = await read('app/partner/bus/boarding/page.tsx');
  assert.match(page, /min-h-14/);
  assert.match(page, /Hepsi bindi/);
  assert.match(page, /Yeniden dene/);
  assert.match(page, /markFailed\(p, ids, boarded, noShow\)/);
  assert.match(await read('app/partner/PartnerShell.tsx'), /href: '\/partner\/bus\/boarding', label: 'Biniş'/);
  assert.match(await read('components/partner/BusScanResult.tsx'), /\/partner\/bus\/boarding\?trip=\$\{encodeURIComponent\(bus\.tripId\)\}&booking=/);
  assert.match(await read('app/partner/redeem/page.tsx'), /<BusScanResult bus=\{result\.bus\} \/>/);
});

test('V14: Gelmedi mark from the server and while saving, Bindi wins over it', () => {
  const r = { ticketId: 'a', bookingId: null, seatNo: 30, passengerName: 'Kağıt', boardingStop: null, alightingStop: null,
    boardingAt: null, boardedAt: null, open: true, noShowAt: '2027-01-01T08:00:00Z', companySale: true };
  assert.equal(B.rowState(r, {}).label, 'Gelmedi');
  assert.equal(B.rowState(r, {}).noShow, true);
  assert.equal(B.rowState(r, { a: { boarded: true, failed: false, noShow: false } }).label, 'Bindi');
  assert.equal(B.rowState({ ...r, noShowAt: null }, { a: { boarded: false, failed: false, noShow: true } }).label, 'Gelmedi');
  assert.match(B.INFO_ONLY_TEXT, /Gelmedi/);
});
