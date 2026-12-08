import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const opts = { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } };
const src = await readFile(new URL('../src/lib/org-status.ts', import.meta.url), 'utf8');
const m = await import(`data:text/javascript;base64,${Buffer.from(ts.transpileModule(src, opts).outputText).toString('base64')}`);

test('the organisations page has an Arşiv filter that asks for ARCHIVED', () => {
  const archive = m.ORG_STATUSES.find(s => s.key === 'ARCHIVED');
  assert.equal(archive?.label, 'Arşiv');
  assert.deepEqual(m.ORG_STATUSES.map(s => s.key), ['PENDING', 'ACTIVE', 'SUSPENDED', 'ARCHIVED']);
  assert.equal(m.ORG_TONE.ARCHIVED, 'neutral');
});

test('archived organisations offer neither approve nor suspend', () => {
  assert.deepEqual(m.orgActions('ARCHIVED'), { approve: false, suspend: false });
  assert.deepEqual(m.orgActions('PENDING'), { approve: true, suspend: true });
  assert.deepEqual(m.orgActions('ACTIVE'), { approve: false, suspend: true });
  assert.deepEqual(m.orgActions('SUSPENDED'), { approve: false, suspend: false });
});
