import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = p => readFile(new URL(p, import.meta.url), 'utf8');

// w1-operasyon 01.01.2027: the preview of a PDF stayed empty in the test browser (no PDF viewer). No CSP anywhere and no
// sandbox on the frame, the services send the detected type (application/pdf): a normal browser shows the blob.
test('PDF preview: PDF type on the blob, a visible download sentence, no frame without a PDF viewer', async () => {
  const src = await read('../src/components/admin/ReviewDialogs.tsx');
  assert.match(src, /new Blob\(\[blob\], \{ type: 'application\/pdf' \}\)/);
  assert.match(src, /pdfViewerEnabled === false/);
  assert.match(src, /kind === 'pdf' && !noPdfViewer && \(\s*<iframe/);
  assert.match(src, /Bu tarayıcı PDF dosyalarını sayfada gösteremiyor\. /);
  assert.match(src, /Belge yukarıda görünmüyorsa /);
  assert.match(src, /belgeyi indirip açın<\/a>/);
  assert.doesNotMatch(src, /sandbox=/);
  const next = await read('../next.config.ts');
  assert.doesNotMatch(next, /Content-Security-Policy/);
});
