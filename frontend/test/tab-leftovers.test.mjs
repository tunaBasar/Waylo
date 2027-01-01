import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

test('D144 2: sign-out clears the trip context, the planner and a kept draft of the tab (keys match their owners)', async () => {
  const source = await readFile(new URL('../src/lib/tab-leftovers.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  const m = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
  const store = new Map([['waylo.tripContext.v1', '{}'], ['waylo_plan', '{}'], ['waylo.formDraft.redirect', '{}'], ['waylo_token', 't']]);
  m.clearTabLeftovers({ removeItem: k => store.delete(k) });
  assert.deepEqual([...store.keys()], ['waylo_token']);
  for (const [file, re] of [['trip-context', /TRIP_CONTEXT_KEY = '([^']+)'/], ['plan', /PLAN_KEY = '([^']+)'/], ['form-draft-redirect', /REDIRECT_DRAFT_KEY = '([^']+)'/]]) {
    const src = await readFile(new URL(`../src/lib/${file}.ts`, import.meta.url), 'utf8');
    assert.ok(m.TAB_LEFTOVER_KEYS.includes(src.match(re)[1]), file);
  }
});
