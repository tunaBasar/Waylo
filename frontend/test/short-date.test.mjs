import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { loadLib } from './_i18n.mjs';

// I18N-GLOSSARY dates: en-GB "Sun 17 Jan" and 17/01/2027, Turkish output unchanged.
const m = await loadLib('short-date.ts');
const { translate } = await loadLib('i18n.ts');
const en = JSON.parse(await readFile(new URL('../src/locales/en.json', import.meta.url), 'utf8'));
const t = (s, v) => translate(en, 'en', s, v);

test('Turkish stays as before', () => {
  assert.equal(m.dayMonthText('2027-01-17'), '17.01');
  assert.equal(m.dayMonthYearText('2027-01-17'), '17.01.2027');
  assert.equal(m.weekdayDayMonthText('2027-01-17'), 'Paz 17.01');
  assert.equal(m.weekdayDayMonthText('2027-01-20T10:00:00', 'tr-TR'), 'Çar 20.01');
});

test('English follows en-GB', () => {
  assert.equal(m.dayMonthText('2027-01-17', 'en-GB'), '17 Jan');
  assert.equal(m.dayMonthYearText('2027-01-17', 'en-GB'), '17/01/2027');
  assert.equal(m.weekdayDayMonthText('2027-01-17', 'en-GB'), 'Sun 17 Jan');
  assert.equal(m.weekdayDayMonthText('2027-01-17', 'en'), 'Sun 17 Jan');
});

test('junk stays as it came', () => {
  assert.equal(m.dayMonthText('soon', 'en-GB'), 'soon');
  assert.equal(m.dayMonthYearText(''), '');
});

test('fare strip chips and the cancel stamp in English', async () => {
  const fares = await loadLib('flight-fares.ts');
  const day = [{ date: '2027-01-17', minPrice: 1699, currency: 'TRY' }];
  assert.equal(fares.fareChips(day, '2027-01-17')[0].title, 'Paz 17.01');
  assert.equal(fares.fareChips(day, '2027-01-17', 'Uçuş yok', 0, t, 'en-GB')[0].title, 'Sun 17 Jan');
  const c = await loadLib('cancellation.ts');
  const rule = { policy: 'FREE_UNTIL', freeHoursBefore: 24 };
  assert.match(c.platformPolicyText('FLIGHT', rule, '2027-01-20T08:45:00Z', undefined, t), /19\/01\/2027 11:45/);
  assert.match(c.platformPolicyText('FLIGHT', rule, '2027-01-20T08:45:00Z'), /19\.01\.2027 11:45/);
});
