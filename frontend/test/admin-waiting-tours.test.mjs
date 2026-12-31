import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

// "Bekleyen işler" and the menu badges come from one SOURCES list; every review queue of the menu needs its row there.
test('agency documents and tours in review are waiting-work sources of the tours menu item', async () => {
  const src = await readFile(new URL('../src/components/admin/WaitingWork.tsx', import.meta.url), 'utf8');
  assert.match(src, /key: 'agency-documents', label: 'Acente belgeleri', href: '\/admin\/tours'/);
  assert.match(src, /adminTourApi\.documents\('PENDING'\)/);
  assert.match(src, /key: 'tours', label: 'İncelemedeki turlar', href: '\/admin\/tours'/);
  assert.match(src, /adminTourApi\.list\('PENDING_REVIEW'\)/);
  const shell = await readFile(new URL('../src/app/admin/AdminShell.tsx', import.meta.url), 'utf8');
  assert.match(shell, /href: '\/admin\/tours'/);
});
