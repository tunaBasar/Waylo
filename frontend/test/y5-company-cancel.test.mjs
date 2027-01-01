import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const load = async (f) => {
  const s = (await readFile(new URL(`../src/lib/${f}`, import.meta.url), 'utf8'))
    .replace(/^import \{ trT, type TFn \} from '\.\/i18n';$/m, "const trT = (s, v) => (v ? s.replace(/\\{(\\w+)\\}/g, (a, k) => (k in v ? String(v[k]) : a)) : s);");
  const { outputText } = ts.transpileModule(s, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
};

test('y5: the refund says when it was sent and what to do, no invented day', async () => {
  const c = await load('cancellation.ts');
  assert.equal(c.refundSentText('2027-01-01T09:10:00Z'),
    'İade bankanıza gönderildi (01.01.2027 12:10). Kartınıza yansıması bankanıza bağlıdır; bir hafta içinde görünmezse bize yazın.');
  assert.match(c.refundSentText(null), /^İade bankanıza gönderildi\. /);
});

test('y5: the help box goes once everything is cancelled; a refunded line shows no tax amount', async () => {
  const box = await readFile(new URL('../src/components/CompanyCancelHelp.tsx', import.meta.url), 'utf8');
  assert.match(box, /every\(\(i\) => !!i\.cancelOutcome\)\) return null/);
  const page = await readFile(new URL('../src/app/(customer)/orders/page.tsx', import.meta.url), 'utf8');
  assert.match(page, /t\('Vergiler dahil'\)\}: \{t\('iade edildi'\)\}/);
  assert.match(page, /SUPPORT_PREFILL_EVENT/);
});
