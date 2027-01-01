import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// lib/points-earn (TOUR-TRUST-CONTRACT 7, y9): what an order earns, when, and why the points box is hidden.
const src = await readFile(new URL('../src/lib/points-earn.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const m = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
const t = (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => String(v?.[k] ?? ''));

test('10.799 TL earn 10.799 points worth 107,99 TL, credited after the service', () => {
  assert.equal(m.earnPoints(5050) + m.earnPoints(5749), 10799);
  assert.equal(m.earnLine(t, 10799), 'Bu siparişten 10.799 puan kazanırsınız (107,99 TL değerinde), hizmeti kullandığınızda hesabınıza eklenir.');
  assert.equal(m.earnLine(t, 0), null);
  assert.match(m.spendHiddenLine(t, 0), /en az 100 puanınız olduğunda/);
});

test('pending: confirmed TRY orders, cancelled items out, earned points off', () => {
  const o = { id: 'o1', status: 'CONFIRMED', currency: 'TRY', items: [{ subtotal: 5050, netAmount: 5050 }, { subtotal: 5749, cancelOutcome: 'REFUND' }] };
  assert.equal(m.pendingForOrder(o, []), 5050);
  assert.equal(m.pendingForOrder(o, [{ type: 'EARN', points: 5050, orderId: 'o1' }]), 0);
  assert.equal(m.pendingForOrder({ ...o, status: 'PENDING' }, []), 0);
  assert.equal(m.pendingLine(t, [o], []), 'Bekleyen puan: 5.050. Hizmeti kullandığınızda hesabınıza eklenir.');
});

test('the app twin is the same file apart from its header line', async () => {
  const body = s => s.split('\n').filter(l => !l.includes('twin of') && !l.includes('pointsEarn.ts') && !l.includes('points-earn.ts')).join('\n');
  const app = await readFile(new URL('../../mobile/src/features/loyalty/pointsEarn.ts', import.meta.url), 'utf8');
  assert.equal(body(app), body(src));
});
