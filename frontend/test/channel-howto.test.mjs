import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const src = await readFile(new URL('../src/lib/channel-howto.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } }).outputText;
const m = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));

test('how to connect: address, header and limits as in docs/CHANNEL-API.md', async () => {
  const ex = m.channelExamples('https://api.waylo.test/');
  assert.equal(ex[0].command, 'curl -H "X-Api-Key: ANAHTARINIZ" "https://api.waylo.test/api/channel/v1/hotels"');
  assert.match(ex[1].command, /\/availability\?from=/);
  const doc = await readFile(new URL('../../docs/CHANNEL-API.md', import.meta.url), 'utf8');
  assert.match(doc, /120 requests per minute/);
  assert.ok(m.CHANNEL_LIMITS.some(l => l.includes('120')));
});

test('the test call reads /hotels and says the result in Turkish', async () => {
  assert.equal(m.testCallText(200, 2, null), 'Bağlantı çalışıyor: anahtar 2 otel görüyor.');
  assert.equal(m.testCallText(401, null, 'API_KEY_INVALID'), 'Anahtar geçersiz veya iptal edilmiş.');
  const c = await readFile(new URL('../src/components/partner/ChannelHowTo.tsx', import.meta.url), 'utf8');
  assert.match(c, /\$\{CHANNEL_BASE_PATH\}\/hotels`, \{ headers: \{ 'X-Api-Key': key\.trim\(\) \}, credentials: 'omit' \}/);
});
