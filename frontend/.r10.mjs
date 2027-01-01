import { chromium } from 'playwright';
import fs from 'node:fs';
const acc = JSON.parse(fs.readFileSync('/tmp/waylo-persona/fiyat-bus1-account.json', 'utf8'));
const S = process.env.SHOTS; const APP = 'http://localhost:' + process.env.PORT;
const b = await chromium.launch({ args: ['--disable-web-security'] }); const c = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'tr-TR' }); const p = await c.newPage();
p.on('pageerror', e => console.log('PAGEERR', e.message.slice(0, 160)));
const text = async () => (await p.evaluate(() => document.body.innerText)).replace(/\n+/g, ' / ');
const keys = async () => p.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('waylo_ticket')).length);
await p.goto(APP + '/login'); await p.waitForTimeout(6000);
await p.locator('input').nth(0).fill(acc.email); await p.locator('input[type=password]').first().fill(acc.password);
await p.getByRole('button', { name: /Giriş yap/ }).last().click(); await p.waitForTimeout(5000);
await p.getByText('Seyahatlerim', { exact: false }).first().click(); await p.waitForTimeout(10000);
await p.screenshot({ path: `${S}/10-list-online.png` });
console.log('saved ticket keys', await keys());
await c.setOffline(true); await p.waitForTimeout(1500);
await p.screenshot({ path: `${S}/11-list-offline.png` });
for (const [name, rx] of [['bus', 'a3fb5433'], ['hotel', '9069bc91']]) {
  const row = p.getByText(new RegExp('#' + rx)).first(); if (await row.count()) await row.click(); else { const opts = await p.evaluate(() => [...document.querySelectorAll('[role=button],[role=link]')].map(e => e.innerText.slice(0, 60)).filter(Boolean)); console.log('rows', opts.slice(0, 12).join(' | ')); await p.getByText(rx === 'a3fb5433' ? /Ankara/ : /Zincir|Kaş|Antalya/).first().click(); }
  await p.waitForTimeout(4000);
  await p.screenshot({ path: `${S}/12-${name}-offline.png`, fullPage: true });
  const tx = await text();
  console.log(name, p.url(), 'saved-note', /Kayıtlı biletiniz/.test(tx), 'plate', (tx.match(/Plaka: [^/]+/) || ['-'])[0], 'code', (tx.match(/[2-9A-Z]{4}-[2-9A-Z]{4}/) || ['-'])[0]);
  if (name === 'bus') console.log('eticket note', /E-bilet ekranı için internet/.test(tx));
  await p.goBack(); await p.waitForTimeout(2500);
}
// restart: reload the app while the API is unreachable (the app's own files stay available like an installed app)
await c.setOffline(false); await c.route('http://localhost:8080/**', r => r.abort('internetdisconnected'));
await p.reload(); await p.waitForTimeout(7000);
await p.screenshot({ path: `${S}/14-restart-offline.png` });
console.log('after restart', p.url(), 'keys', await keys(), (await text()).slice(0, 200));
await c.unroute('http://localhost:8080/**');
// sign out: log in again, then Hesap -> Çıkış yap
await p.goto(APP + '/login'); await p.waitForTimeout(5000);
await p.locator('input').nth(0).fill(acc.email); await p.locator('input[type=password]').first().fill(acc.password);
await p.getByRole('button', { name: /Giriş yap/ }).last().click(); await p.waitForTimeout(5000);
await p.getByText('Hesap', { exact: true }).last().click(); await p.waitForTimeout(3000);
await p.getByText(/Çıkış yap/).first().click(); await p.waitForTimeout(1500);
const confirm = p.getByRole('button', { name: /Çıkış yap|Evet/ }); if (await confirm.count()) await confirm.last().click().catch(() => {});
await p.waitForTimeout(3000);
await p.screenshot({ path: `${S}/15-signed-out.png` });
console.log('after sign out keys', await keys(), 'orders snapshot', await p.evaluate(() => !!localStorage.getItem('waylo.orders.v1')));
await b.close();
