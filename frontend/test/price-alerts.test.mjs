import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// D130: the hotel helper is its own import-free file, loaded as a data URL
const hotel = ts.transpileModule(await readFile(new URL('../src/lib/hotel-price-alert.ts', import.meta.url), 'utf8'),
  { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const hotelUrl = `data:text/javascript;base64,${Buffer.from(hotel).toString('base64')}`;
const source = (await readFile(new URL('../src/lib/price-alerts.ts', import.meta.url), 'utf8'))
  .replace(/^import \{ api \} from .*$/m, "const api = {};").replace("from './hotel-price-alert'", `from '${hotelUrl}'`);
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const m = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

test('alertRequestFromFlightSearch upper-cases codes and keeps adults', () => {
  assert.deepEqual(m.alertRequestFromFlightSearch({ from: ' ist ', to: 'ayt', date: '2026-12-12', adults: 2 }),
    { vertical: 'FLIGHT', origin: 'IST', destination: 'AYT', travelDate: '2026-12-12', adults: 2 });
});

test('alertRequestFromBusSearch trims cities and sends no adults', () => {
  const r = m.alertRequestFromBusSearch({ fromCity: ' Ankara ', toCity: 'Izmir', date: '2026-12-06' });
  assert.deepEqual(r, { vertical: 'BUS', origin: 'Ankara', destination: 'Izmir', travelDate: '2026-12-06' });
  assert.equal('adults' in r, false);
});

test('createResultText maps 201, 200, limit, invalid and others', () => {
  assert.equal(m.createResultText(201), 'Fiyat alarmı kuruldu. Fiyat düşerse bildirim gelir.');
  assert.equal(m.createResultText(200), 'Bu arama için alarmınız zaten var.');
  assert.equal(m.createResultText('PRICE_ALERT_LIMIT'), 'En fazla 10 aktif fiyat alarmınız olabilir.');
  assert.match(m.createResultText('PRICE_ALERT_INVALID'), /kurulamaz/);
  assert.equal(m.createResultText('X'), 'Fiyat alarmı kurulamadı. Tekrar deneyin.');
  assert.equal(m.createResultText(null), 'Fiyat alarmı kurulamadı. Tekrar deneyin.');
});

test('createStatusFromAlert heuristic is gone, status comes from the response', () => {
  assert.equal(m.createStatusFromAlert, undefined);
  assert.equal(m.createResultText(201), 'Fiyat alarmı kuruldu. Fiyat düşerse bildirim gelir.');
  assert.equal(m.createResultText(200), 'Bu arama için alarmınız zaten var.');
});

test('row formatting: route, date, passengers, prices, status', () => {
  assert.equal(m.alertRoute({ origin: 'IST', destination: 'AYT' }), 'IST -> AYT');
  assert.equal(m.alertDateText('2026-12-12'), '12 Aralık 2026');
  assert.equal(m.alertPassengersText({ vertical: 'FLIGHT', adults: 2 }), '2 yolcu');
  assert.equal(m.alertPassengersText({ vertical: 'BUS', adults: 1 }), null);
  assert.match(m.alertFirstPriceText({ baselinePrice: 1650, currency: 'TRY' }), /^İlk fiyat .*1\.650,00/);
  assert.equal(m.alertFirstPriceText({ baselinePrice: null, currency: 'TRY' }), null);
  assert.match(m.alertNowPriceText({ lastPrice: 1480, currency: 'TRY' }), /^Şimdi .*1\.480,00/);
  assert.equal(m.alertNowPriceText({ lastPrice: null, currency: 'TRY' }), 'Satışta yok');
  assert.equal(m.alertStatusText('ACTIVE'), 'Aktif');
  assert.equal(m.alertStatusText('EXPIRED'), 'Süresi doldu');
});

test('alertSearchUrl: flights add adults only above 1, bus uses from/to/date', () => {
  const f = { vertical: 'FLIGHT', origin: 'IST', destination: 'AYT', travelDate: '2026-12-12', adults: 1 };
  assert.equal(m.alertSearchUrl(f), '/flights?from=IST&to=AYT&date=2026-12-12');
  assert.equal(m.alertSearchUrl({ ...f, adults: 2 }), '/flights?from=IST&to=AYT&date=2026-12-12&adults=2');
  assert.equal(m.alertSearchUrl({ vertical: 'BUS', origin: 'Ankara', destination: 'İzmir', travelDate: '2026-12-06', adults: 1 }),
    '/bus?from=Ankara&to=%C4%B0zmir&date=2026-12-06');
});