import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = p => readFile(new URL(`../src/${p}`, import.meta.url), 'utf8');

test('the phone booking form is reachable from the calendar header and the hotel orders page', async () => {
  const cal = await read('app/partner/calendar/page.tsx');
  assert.match(cal, /window\.location\.hash = OWN_SALE_ANCHOR/);
  assert.match(cal, /allotmentLowered\(edits\.allotment/);
  const card = await read('components/partner/OwnSalesCard.tsx');
  assert.match(card, /id=\{OWN_SALE_ANCHOR\}/);
  assert.match(card, /addEventListener\('hashchange', openFromHash\)/);
  assert.match(card, /\{OWN_SALE_BUTTON\}/);
  const orders = await read('app/partner/orders/page.tsx');
  assert.match(orders, /<OwnSalesInOrders hotelId=\{hotelId\}/);
  const list = await read('components/partner/OwnSalesInOrders.tsx');
  assert.match(list, /href=\{`\/partner\/arrivals#\$\{OWN_SALE_ANCHOR\}`\}/);
  assert.match(list, /Telefon\/resepsiyon/);
  // y6: the reception writes it in "Gelenler", the hash opens the form there
  const arrivals = await read('components/partner/HotelArrivals.tsx');
  assert.match(arrivals, /<OwnSaleQuickForm /);
  assert.match(arrivals, /window\.location\.hash === `#\$\{OWN_SALE_ANCHOR\}`/);
});
