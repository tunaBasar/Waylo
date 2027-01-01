import { chromium } from 'playwright';
import fs from 'node:fs';
const acc = JSON.parse(fs.readFileSync('/tmp/waylo-persona/fiyat-bus1-account.json', 'utf8'));
const S = process.env.SHOTS;
const b = await chromium.launch(); const c = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'tr-TR' }); const p = await c.newPage(); p.on('pageerror', e => console.log('PAGEERR', e.message.slice(0, 400), (e.stack||'').split('\n').slice(1,4).join(' ')));
await p.goto('http://localhost:8081/login'); await p.waitForTimeout(6000);
const inputs = p.locator('input'); console.log('inputs', await inputs.count());
await inputs.nth(0).fill(acc.email); await p.locator('input[type=password]').first().fill(acc.password);
await p.screenshot({ path: `${S}/00-login.png` });
await p.getByRole('button', { name: /Giriş yap/ }).last().click();
await p.waitForTimeout(5000); console.log('after login', p.url());
await p.getByText('Seyahatlerim', { exact: false }).first().click(); await p.waitForTimeout(9000); console.log('at', p.url());
await p.screenshot({ path: `${S}/01-list-online.png` });
const keys = await p.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('waylo_ticket')));
console.log('stored keys', keys.length, keys.slice(0, 6).join(','));
await c.setOffline(true); await p.waitForTimeout(1500);
await p.screenshot({ path: `${S}/02-list-offline.png` });
console.log('LIST', (await p.evaluate(() => document.body.innerText)).replace(/\n+/g, ' / ').slice(0, 400));
const rows = p.getByText(/Sipariş #|#a3fb5433|#9069bc91|Ankara|Antalya|Otel/);
console.log('rows', await rows.count());
for (const [name, id] of [['bus', 'a3fb5433'], ['hotel', '9069bc91']]) {
  const el = p.getByText(new RegExp(id)).first();
  if (await el.count()) { await el.click(); } else { await p.evaluate(h => window.history.pushState({}, '', h), '/orders/' + id); }
  await p.waitForTimeout(4000);
  await p.screenshot({ path: `${S}/03-${name}-offline.png`, fullPage: true });
  console.log(name.toUpperCase(), p.url(), (await p.evaluate(() => document.body.innerText)).replace(/\n+/g, ' / ').slice(0, 500));
  await p.goBack(); await p.waitForTimeout(2500);
}
await b.close();
