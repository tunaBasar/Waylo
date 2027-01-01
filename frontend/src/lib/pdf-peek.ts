/**
 * A look into a PDF without a viewer and without a new dependency (hog 01.01.2027, document preview): the number of
 * pages, the text of the pages and the first scanned image (JPEG). Used when the browser has no PDF viewer (headless
 * test browsers, some phones) and to say "this file has no page" instead of an empty frame.
 * Reads simple PDFs only: text in (..) Tj and [..] TJ, streams plain or FlateDecode. Anything else just yields less text.
 */

export interface PdfPeek { pages: number; text: string[]; jpeg: Uint8Array | null }

/** Bytes as a string with one char per byte (latin1), so offsets match the bytes. */
export function latin1(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return s;
}

export function pdfPageCount(raw: string): number {
  return (raw.match(/\/Type\s*\/Page(?![s\w])/g) ?? []).length;
}

function unescapePdf(s: string): string {
  return s.replace(/\\([nrtbf()\\]|[0-7]{1,3})/g, (_, c: string) => {
    if (/^[0-7]/.test(c)) return String.fromCharCode(parseInt(c, 8));
    return ({ n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' } as Record<string, string>)[c] ?? c;
  });
}

/** The text lines of one content stream: every BT..ET text object, T* / Td / TJ break lines loosely. */
export function pdfTextOf(content: string): string[] {
  const lines: string[] = [];
  let line = '';
  const re = /\((?:\\.|[^\\)])*\)|\[(?:\((?:\\.|[^\\)])*\)|[^\]])*\]\s*TJ|T\*|Td|TD|ET|'/g;
  for (const m of content.match(re) ?? []) {
    if (m.startsWith('(')) line += unescapePdf(m.slice(1, -1));
    else if (m.startsWith('[')) line += (m.match(/\((?:\\.|[^\\)])*\)/g) ?? []).map(p => unescapePdf(p.slice(1, -1))).join('');
    else if (line.trim()) { lines.push(line.trim()); line = ''; }
  }
  if (line.trim()) lines.push(line.trim());
  return lines;
}

async function inflate(data: Uint8Array): Promise<string | null> {
  if (typeof DecompressionStream === 'undefined') return null;
  try {
    const out = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate'));
    return latin1(new Uint8Array(await new Response(out).arrayBuffer()));
  } catch {
    return null;
  }
}

export async function peekPdf(bytes: Uint8Array): Promise<PdfPeek> {
  const raw = latin1(bytes);
  const text: string[] = [];
  let jpeg: Uint8Array | null = null;
  const re = /<<((?:[^<>]|<<(?:[^<>]|<<[^<>]*>>)*>>)*)>>\s*stream\r?\n/g;
  for (let m = re.exec(raw); m; m = re.exec(raw)) {
    const dict = m[1];
    const start = m.index + m[0].length;
    const end = raw.indexOf('endstream', start);
    if (end < 0) break;
    // the end of line before "endstream" is not data: a zlib stream with it fails to inflate
    const len = /\/Length\s+(\d+)(?!\s+\d+\s+R)/.exec(dict);
    let stop = end;
    if (len && start + Number(len[1]) <= end) stop = start + Number(len[1]);
    else while (stop > start && (raw[stop - 1] === '\n' || raw[stop - 1] === '\r')) stop--;
    const data = bytes.subarray(start, stop);
    if (/\/DCTDecode/.test(dict)) { if (!jpeg) jpeg = data; continue; }
    if (/\/Subtype\s*\/Image|\/Type\s*\/XObject|\/Length1|\/FontFile/.test(dict)) continue;
    const content = /\/FlateDecode/.test(dict) ? await inflate(data) : /\/Filter/.test(dict) ? null : raw.slice(start, stop);
    if (content && /\bBT\b/.test(content)) text.push(...pdfTextOf(content));
  }
  return { pages: pdfPageCount(raw), text, jpeg };
}
