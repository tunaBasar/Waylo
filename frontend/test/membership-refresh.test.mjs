import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/membership-refresh.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const { membershipStatusChanged } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

test('an approved application is a change, the same answer is not', () => {
  const a = [{ organizationId: 'o', organizationStatus: 'PENDING', submittedAt: '2027-01-01' }];
  assert.equal(membershipStatusChanged(a, [{ ...a[0], organizationStatus: 'ACTIVE' }]), true);
  assert.equal(membershipStatusChanged(a, [{ ...a[0] }]), false);
});

test('the partner context asks again while an application is pending', async () => {
  const ctx = await readFile(new URL('../src/lib/partner-context.tsx', import.meta.url), 'utf8');
  assert.match(ctx, /const pending = memberships\.some\(m => m\.organizationStatus === 'PENDING'\)/);
  assert.match(ctx, /addEventListener\('visibilitychange', refresh\)/);
});
