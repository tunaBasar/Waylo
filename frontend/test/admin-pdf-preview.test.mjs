import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = p => readFile(new URL(p, import.meta.url), 'utf8');

// w1-operasyon 01.01.2027: the preview of a PDF stayed empty in the test browser (no PDF viewer). No CSP anywhere and no
// sandbox on the frame, the services send the detected type (application/pdf): a normal browser shows the blob.
test('PDF preview: PDF type on the blob, read content without a PDF viewer, empty PDF named', async () => {
  const src = await read('../src/components/admin/ReviewDialogs.tsx');
  assert.match(src, /new Blob\(\[blob\], \{ type: 'application\/pdf' \}\)/);
  assert.match(src, /pdfViewerEnabled === false/);
  assert.match(src, /kind === 'pdf' && !emptyPdf && !noPdfViewer && \(\s*<iframe/);
  // hog 01.01.2027: without a viewer the text and the scanned image read from the file, a PDF without a page says so
  assert.match(src, /Bu tarayıcı PDF dosyalarını gösteremiyor\. Aşağıda dosyadan okunan içerik var\./);
  assert.match(src, /Bu PDF dosyasında hiç sayfa yok/);
  assert.match(src, /peekPdf\(/);
  assert.match(src, />İndir\s*<\/a>/);
  assert.doesNotMatch(src, /sandbox=/);
  const next = await read('../next.config.ts');
  assert.doesNotMatch(next, /Content-Security-Policy/);
});
