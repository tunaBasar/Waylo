import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const src = await readFile(new URL('../src/lib/publication-requirements.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } }).outputText;
const m = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));

test('empty description and one photo are listed before sending, the button says it (s6)', () => {
  const r = m.publicationRequirements({ description: '', photos: [{ reviewStatus: 'PENDING' }], roomTypes: 1, ratePlans: 1, tourismState: 'PENDING' });
  assert.deepEqual(r.filter(x => !x.ok).map(x => x.key), ['description', 'photos']);
  assert.equal(m.submitLabel(r), 'Önce tamamlayın: açıklama, 2 fotoğraf daha');
  const ok = m.publicationRequirements({ description: 'Deniz kenarı', photos: [1, 2, 3].map(() => ({ reviewStatus: 'APPROVED' })),
    roomTypes: 2, ratePlans: 1, tourismState: 'APPROVED' });
  assert.equal(m.submitLabel(ok), 'Yayın için gönder');
  const rejected = m.publicationRequirements({ description: 'x', photos: [{ reviewStatus: 'REJECTED' }, { reviewStatus: 'APPROVED', deleted: true }],
    roomTypes: 0, ratePlans: 0, tourismState: 'MISSING' });
  assert.equal(rejected.filter(x => !x.ok).length, 4);
});
