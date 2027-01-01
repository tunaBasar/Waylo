// Runtime a11y audit (read only, persona accounts): axe WCAG 2.0/2.1 A+AA and 2.2 AA serious+critical in light and dark,
// targets under 44 px, no horizontal scroll at 320 px and at 360 px with the system text at 130 %, one h1.
// Usage: WEB=http://localhost:3000 API=http://localhost:8080 PERSONA_STATE=/tmp/waylo-persona/hazir/_state.json \
//   node scripts/a11y-audit/audit.mjs scripts/a11y-audit/pages.json > out.json   (run from the repo root, frontend deps installed)
import { chromium } from '../../frontend/node_modules/playwright/index.mjs';
import fs from 'node:fs';
const AXE = fs.readFileSync(new URL('../../frontend/node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');
const WEB = process.env.WEB || 'http://localhost:3000', API = process.env.API || 'http://localhost:8080';
const pass = JSON.parse(fs.readFileSync(process.env.PERSONA_STATE || '/tmp/waylo-persona/hazir/_state.json', 'utf8')).passwords;
// more accounts: EXTRA_PASS=a.json,b.json (each {"passwords": {email: password}}) or SEED_PASS='{"email":"password"}'
for (const f of (process.env.EXTRA_PASS || '').split(',').filter(Boolean)) Object.assign(pass, JSON.parse(fs.readFileSync(f, 'utf8')).passwords);
if (process.env.SEED_PASS) Object.assign(pass, JSON.parse(process.env.SEED_PASS));
const pages = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
// SESSION_FILE keeps one login per account across runs, so the login limiter is not hit (hog 01.01)
const SESSION_FILE = process.env.SESSION_FILE;
const sessions = SESSION_FILE && fs.existsSync(SESSION_FILE) ? JSON.parse(fs.readFileSync(SESSION_FILE, 'utf8')) : {};
async function login(email) {
  if (sessions[email]) return sessions[email];
  const r = await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: pass[email], rememberMe: true }) });
  const d = (await r.json().catch(() => ({}))).data; if (!d) throw new Error(`login ${email} ${r.status}`);
  sessions[email] = d;
  if (SESSION_FILE) fs.writeFileSync(SESSION_FILE, JSON.stringify(sessions), { mode: 0o600 });
  return d;
}
const browser = await chromium.launch();
const out = [];
for (const p of pages) {
  for (const mode of ['light', 'dark', 'narrow', 'big']) {
    const ctx = await browser.newContext({ locale: 'tr-TR', timezoneId: 'Europe/Istanbul', colorScheme: mode === 'dark' ? 'dark' : 'light',
      viewport: mode === 'narrow' ? { width: 320, height: 640 } : mode === 'big' ? { width: 360, height: 760 } : { width: 1280, height: 900 } });
    // big: 360 px with the system text at 130 % (root font size), hog 01.01
    if (mode === 'big') await ctx.addInitScript(() => { document.addEventListener('DOMContentLoaded', () => { document.documentElement.style.fontSize = '130%'; }); });
    if (p.as) {
      let s;
      try { s = await login(p.as); } catch (e) { out.push({ page: p.name, url: p.url, mode, error: String(e) }); await ctx.close(); continue; }
      const user = { id: s.userId, firstName: s.firstName, lastName: s.lastName, email: s.email, role: s.role, emailVerified: s.emailVerified };
      await ctx.addInitScript(([u, t, rf]) => { localStorage.setItem('waylo_user', u); localStorage.setItem('waylo_token', t); localStorage.setItem('waylo_refresh', rf); },
        [JSON.stringify(user), s.token, s.refreshToken]);
    }
    const page = await ctx.newPage();
    const res = { page: p.name, url: p.url, mode };
    try {
      await page.goto(WEB + p.url, { waitUntil: 'domcontentloaded', timeout: 45000 });
      await page.waitForTimeout(p.wait ?? 4000);
      if (p.click) for (const c of p.click) { try { await page.locator(c).first().click({ timeout: 4000 }); await page.waitForTimeout(800); } catch { res.clickMiss = (res.clickMiss ?? []).concat(c); } }
      await page.addScriptTag({ content: AXE });
      res.axe = await page.evaluate(async () => {
        const r = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } });
        return r.violations.filter(v => v.impact === 'serious' || v.impact === 'critical')
          .map(v => `${v.id}: ${v.nodes.slice(0, 4).map(n => n.target.join(' ')).join(' | ')}`);
      });
      if (mode !== 'dark') res.small = await page.evaluate(() => [...document.querySelectorAll('main a[href], main button, main input:not([type=hidden]), main select, main textarea, main summary, main [role=button]')]
        .filter(e => { const b = e.getBoundingClientRect(); const cs = getComputedStyle(e); return b.width > 0 && b.height > 0 && cs.visibility !== 'hidden' && (b.height < 44 || b.width < 24) && !(e.tagName === 'A' && e.closest('p,li,dd,td')); })
        .slice(0, 8).map(e => `${e.tagName.toLowerCase()} "${(e.getAttribute('aria-label') || e.textContent || e.getAttribute('name') || '').trim().slice(0, 40)}" ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`));
      if (mode === 'narrow' || mode === 'big') res.hscroll = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      res.h1 = await page.locator('h1').count();
      res.title = (await page.title()).slice(0, 60);
    } catch (e) { res.error = String(e).slice(0, 200); }
    out.push(res);
    await ctx.close();
  }
}
await browser.close();
console.log(JSON.stringify(out, null, 1));
