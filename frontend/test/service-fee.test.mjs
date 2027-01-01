import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function load() {
  const source = await readFile(new URL('../src/lib/service-fee.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

test('fee line per passenger, hidden when off or zero', async () => {
  const { serviceFeeLabel, effectiveFee } = await load();
  assert.equal(serviceFeeLabel(49), 'Hizmet bedeli (yolcu başına 49,00 TL)');
  assert.equal(serviceFeeLabel(0), null);
  assert.equal(effectiveFee({ vertical: 'FLIGHT', amount: 49, currency: 'TRY', enabled: false }), 0);
  assert.equal(effectiveFee({ vertical: 'FLIGHT', amount: 49, currency: 'TRY', enabled: true }), 49);
  assert.equal(effectiveFee(null), 0);
});

test('fee total per passenger and leg', async () => {
  const { serviceFeeTotal, cartFlightLegs } = await load();
  assert.equal(serviceFeeTotal(49, 3), 147);
  assert.equal(serviceFeeTotal(49.9, 2, 2), 199.6);
  const items = [
    { vertical: 'FLIGHT', request: { flightPassengers: [{}, {}] } },
    { vertical: 'FLIGHT', request: { offerId: 'x' } },
    { vertical: 'HOTEL', request: {} },
  ];
  assert.equal(cartFlightLegs(items), 3);
});

test('cancel text and total label', async () => {
  const m = await load();
  assert.equal(m.SERVICE_FEE_NOT_REFUNDED, 'Hizmet bedeli iade edilmez.');
  assert.equal(m.SERVICE_FEE_TOTAL_LABEL, 'Hizmet bedeli dahil toplam');
});

test('carrier and agent lines', async () => {
  const { carrierAgentLines, airlineFromFlightNumber } = await load();
  assert.deepEqual(carrierAgentLines('Pegasus'), ['Bu uçuşu Pegasus gerçekleştirir, Waylo satışa aracılık eder.']);
  assert.deepEqual(carrierAgentLines('British Airways', undefined, 'DUFFEL'), ['Bu uçuşu British Airways gerçekleştirir. Bileti havayolu düzenler, Waylo satışa aracılık eder.']);
  assert.equal(carrierAgentLines(null)[0], 'Bu uçuşu Havayolu gerçekleştirir, Waylo satışa aracılık eder.');
  assert.equal(airlineFromFlightNumber('tk100'), 'Türk Hava Yolları');
  assert.equal(airlineFromFlightNumber('WY12'), 'WY');
  assert.equal(airlineFromFlightNumber(''), null);
});

test('admin fee input parsing', async () => {
  const { parseFee } = await load();
  assert.equal(parseFee('49'), 49);
  assert.equal(parseFee('49,90'), 49.9);
  assert.equal(parseFee('1.000,00'), 1000);
  assert.equal(parseFee('49.5'), 49.5);
  assert.equal(parseFee('49,999'), null);
  assert.equal(parseFee('-1'), null);
  assert.equal(parseFee('10001'), null);
});

test('cart summary: the first number is the sum of the lines, the fee is contained', async () => {
  const { cartSummaryNumbers } = await load();
  // persona: fares 34.463,80 + fee 294 = lines 34.757,80
  assert.deepEqual(cartSummaryNumbers(34463.8, 294), { items: 34757.8, contained: 294 });
  assert.deepEqual(cartSummaryNumbers(1000, 0), { items: 1000, contained: 0 });
});

test('i2: the fee line in words, 3 seated on 2 flights with a lap baby', async () => {
  const src = await (await import('node:fs/promises')).readFile(new URL('../src/lib/service-fee.ts', import.meta.url), 'utf8');
  const ts = (await import('typescript')).default;
  const js = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
  const f = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
  const pax = [{ type: 'ADULT' }, { type: 'ADULT' }, { type: 'CHILD' }, { type: 'INFANT' }];
  const items = [{ vertical: 'FLIGHT', request: { flightPassengers: pax } }, { vertical: 'FLIGHT', request: { flightPassengers: pax } }, { vertical: 'HOTEL', request: {} }];
  assert.equal(f.cartFlightLegs(items), 6);
  assert.equal(f.feeLegsText(items), '3 yolcu, 2 uçuş, bebek ücretsiz');
  assert.equal(f.feeLegsText([items[0], { vertical: 'FLIGHT', request: { flightPassengers: pax.slice(0, 2) } }]), '5 yolcu-uçuş, bebek ücretsiz');
});
