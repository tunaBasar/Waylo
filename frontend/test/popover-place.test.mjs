import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// components/calendar/popover-place (i4-cift 01.01.2027): the calendar panel always lies inside the window.
async function load() {
  const source = await readFile(new URL('../src/components/calendar/popover-place.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}
const PANEL = { width: 304, height: 380 };

test('a field in the right column of a 412 px phone: the panel moves left into the window', async () => {
  const { placePopover } = await load();
  const field = { left: 214, top: 300, width: 182, height: 64 };
  const p = placePopover(field, PANEL, { width: 412, height: 915 }, 64);
  assert.equal(field.left + p.left, 412 - 8 - 304);
  assert.equal(p.above, false);
  assert.equal(p.top, 64 + 8);
});

test('a field on the left stays where it is; a very narrow window keeps the 8 px margin', async () => {
  const { placePopover } = await load();
  assert.equal(placePopover({ left: 16, top: 100, width: 180, height: 64 }, PANEL, { width: 412, height: 915 }).left, 0);
  assert.equal(placePopover({ left: 4, top: 100, width: 180, height: 64 }, { width: 304, height: 380 }, { width: 320, height: 600 }).left, 4);
});

test('not enough room below (bottom bar counted), more above: it opens upwards; neither: below', async () => {
  const { placePopover } = await load();
  const low = placePopover({ left: 16, top: 600, width: 180, height: 64 }, PANEL, { width: 412, height: 915 }, 64);
  assert.equal(low.above, true);
  assert.equal(low.top, -(380 + 8));
  assert.equal(placePopover({ left: 16, top: 100, width: 180, height: 64 }, PANEL, { width: 412, height: 400 }, 64).above, false);
});
