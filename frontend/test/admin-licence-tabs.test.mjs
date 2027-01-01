import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = p => readFile(new URL(p, import.meta.url), 'utf8');

// w1-operasyon 01.01.2027 "only the waiting ones": the server already returned every status (status absent), mixed in
// one list; now tabs split them and a search finds a driver by name or e-mail
test('driver licences: Bekleyen, Onaylı, Reddedilen, Tümü tabs and a name or e-mail search over every status', async () => {
  const src = await read('../src/app/admin/driver-licences/page.tsx');
  assert.match(src, /driverLicenceApi\.adminList\(undefined, country \|\| undefined\)/);
  assert.match(src, /PENDING: 'Bekleyen', APPROVED: 'Onaylı', REJECTED: 'Reddedilen', ALL: 'Tümü'/);
  assert.match(src, /matchesQuery\(query, i\.fullName, users\[i\.userId\]\?\.email\)/);
  assert.match(src, /rows=\{shown\}/);
  assert.match(src, /decisionLine\(l\.status, l\.reviewedAt/);
  assert.match(src, /Red nedeni: \{l\.rejectReason\}/);
  const svc = await read('../../car-rental-service/src/main/java/com/waylo/carrentalservice/service/DriverLicenceService.java');
  assert.match(svc, /status == null \? licences\.findAllByOrderBySubmittedAtDesc\(\)/);
});
