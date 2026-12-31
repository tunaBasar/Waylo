import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

// TourService accepts freeCancelDays 1 to 30 (m.16); the form says what he may enter and what it does.
test('the tour form explains the 1 to 30 days and the effect of fewer days', async () => {
  const lib = await readFile(new URL('../src/lib/tours.ts', import.meta.url), 'utf8');
  const hint = lib.match(/FREE_CANCEL_DAYS_HINT =\s*'([^']*(?:\\'[^']*)*)'\s*\+\s*'([^']*)'/);
  assert.ok(hint);
  const text = hint[1] + hint[2];
  assert.match(text, /1 ile 30 arasında/);
  assert.match(text, /örneğin 7 girerseniz/);
  assert.match(lib, /r\.freeCancelDays < 1 \|\| r\.freeCancelDays > 30/);
  const server = await readFile(new URL('../../package-booking-service/src/main/java/com/waylo/packagebookingservice/tour/TourService.java', import.meta.url), 'utf8');
  assert.match(server, /MAX_FREE_CANCEL_DAYS = 30/);
  const editor = await readFile(new URL('../src/components/tours/TourEditor.tsx', import.meta.url), 'utf8');
  assert.match(editor, /hint: FREE_CANCEL_DAYS_HINT/);
});
