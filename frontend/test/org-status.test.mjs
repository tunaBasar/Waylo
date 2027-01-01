import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const opts = { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } };
const src = await readFile(new URL('../src/lib/org-status.ts', import.meta.url), 'utf8');
const m = await import(`data:text/javascript;base64,${Buffer.from(ts.transpileModule(src, opts).outputText).toString('base64')}`);

test('the organisations page has a Taslak and an Arşiv filter', () => {
  const archive = m.ORG_STATUSES.find(s => s.key === 'ARCHIVED');
  assert.equal(archive?.label, 'Arşiv');
  assert.deepEqual(m.ORG_STATUSES.map(s => s.key), ['PENDING', 'DRAFT', 'ACTIVE', 'SUSPENDED', 'ARCHIVED']);
  assert.equal(m.ORG_TONE.ARCHIVED, 'neutral');
});

test('archived organisations offer neither approve nor suspend, Geri çevir only for a sent application', () => {
  assert.deepEqual(m.orgActions('ARCHIVED'), { approve: false, suspend: false, giveBack: false, reinstate: false });
  assert.deepEqual(m.orgActions('PENDING'), { approve: true, suspend: true, giveBack: false, reinstate: false });
  assert.deepEqual(m.orgActions('PENDING', '2026-12-30T10:00:00Z'), { approve: true, suspend: true, giveBack: true, reinstate: false });
  assert.deepEqual(m.orgActions('ACTIVE', '2026-12-30T10:00:00Z'), { approve: false, suspend: true, giveBack: false, reinstate: false });
  assert.deepEqual(m.orgActions('SUSPENDED'), { approve: false, suspend: false, giveBack: false, reinstate: true });
  assert.ok(m.SUSPEND_STOPS.some(t => /ödemesi alınmaz/.test(t)));
  assert.ok(m.SUSPEND_GOES_ON.some(t => /hizmet verir/.test(t)));
});

test('a PENDING organization without a sent application is labelled Taslak', () => {
  assert.equal(m.orgStatusLabel('PENDING', null), 'Taslak');
  assert.equal(m.orgStatusLabel('PENDING', '2026-12-30T10:00:00Z'), 'Onay bekleyen');
  assert.equal(m.orgStatusLabel('SUSPENDED', null), 'Askıya alınmış');
});
