import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = p => readFile(new URL(p, import.meta.url), 'utf8');

// w1-operasyon 01.01.2027: one minute after a decision the row still counted it (the provider only polled every 60 s)
test('every successful admin decision fires ADMIN_CHANGED_EVENT and the waiting-work provider reloads on it', async () => {
  const api = await read('../src/lib/api.ts');
  assert.match(api, /export const ADMIN_CHANGED_EVENT = 'waylo:admin-changed'/);
  assert.match(api, /options\.method !== 'GET' && path\.startsWith\('\/api\/admin\/'\)[^]*dispatchEvent\(new Event\(ADMIN_CHANGED_EVENT\)\)/);
  const ww = await read('../src/components/admin/WaitingWork.tsx');
  assert.match(ww, /window\.addEventListener\(ADMIN_CHANGED_EVENT, reload\)/);
  assert.match(ww, /window\.removeEventListener\(ADMIN_CHANGED_EVENT, reload\)/);
  assert.match(ww, /if \(n === seq\.current\) setItems\(r\)/);
});

test('the event fires only after a successful non-GET admin request', async () => {
  const api = await read('../src/lib/api.ts');
  const fn = api.slice(api.indexOf('async function request<T>'), api.indexOf('export class ApiError'));
  // parseBody throws on an error status before the event line
  assert.ok(fn.indexOf('await parseBody') < fn.indexOf('dispatchEvent'));
});

// "İncelenecek ödeme alma bilgisi yok" stood above a waiting IBAN: two queues on one tab, the profiles had no row
test('payout profiles have their own row from the same rule as the list on the payouts tab', async () => {
  const lib = await read('../src/lib/payout-profile.ts');
  assert.match(lib, /export async function reviewPayoutProfiles\(\)[^]*'SUBMITTED'[^]*'SYNC_FAILED'/);
  const ww = await read('../src/components/admin/WaitingWork.tsx');
  assert.match(ww, /key: 'payout-profiles', label: 'Ödeme alma bilgileri', href: '\/admin\/payouts'[^]*reviewPayoutProfiles\(\)/);
  assert.match(ww, /key: 'bank-accounts'[^]*adminApi\.bankAccounts\('PENDING_VERIFICATION'\)/);
  const review = await read('../src/components/admin/PayoutProfilesReview.tsx');
  assert.match(review, /setItems\(await reviewPayoutProfiles\(\)\)/);
  assert.match(review, /Onay bekleyen banka hesapları \(IBAN\) en üstteki cümlede sayılır ve aşağıda listelenir\./);
  const page = await read('../src/app/admin/payouts/page.tsx');
  assert.match(page, /adminApi\.bankAccounts\('PENDING_VERIFICATION'\)/);
});
