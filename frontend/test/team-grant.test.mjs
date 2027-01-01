import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const load = async p => {
  const src = await readFile(new URL(p, import.meta.url), 'utf8');
  const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } }).outputText;
  return import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
};

test('choosing the hotel after the role keeps the role (s6: yönetici became personel)', async () => {
  const m = await load('../src/lib/partner-permissions.ts');
  const owner = { roles: [{ role: 'ORGANIZATION_OWNER', scopeType: 'ORGANIZATION', scopeId: 'org' }] };
  let chosen = 'HOTEL_STAFF';
  const effective = hotel => { const o = m.grantableRolesFor(owner, hotel); return o.includes(chosen) ? chosen : (o[0] ?? chosen); };
  chosen = 'HOTEL_MANAGER';
  assert.equal(effective('kas'), 'HOTEL_MANAGER');
  assert.equal(effective('bodrum'), 'HOTEL_MANAGER');
  const page = await readFile(new URL('../src/app/partner/team/page.tsx', import.meta.url), 'utf8');
  assert.match(page, /role: effectiveRole, hotelId: targetHotel/);
});

test('the notice names what was given and an older role of the same person', async () => {
  const { grantNotice } = await load('../src/lib/team-grant.ts');
  assert.equal(grantNotice('Otel yöneticisi', 'Zincir Kaş', ['Otel personeli']),
    'Otel yöneticisi rolü verildi (Zincir Kaş). Bu kişinin burada ayrıca Otel personeli rolü var, gerekmiyorsa listeden kaldırın.');
  assert.equal(grantNotice('Çalışan', null, []), 'Çalışan rolü verildi.');
});
