/** Pure rules of the FileDrop tile (UX-FIXES-CONTRACT 5): accepted types, size limit and display helpers. */

// Import-free t() default (I18N-GLOSSARY: `t: TFn = trT` last).
type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: TFn = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);

export const FILE_DROP_MAX_BYTES = 10 * 1024 * 1024;
export const FILE_DROP_ACCEPT = 'application/pdf,image/jpeg,image/png';
export const FILE_DROP_HINT = 'PDF, JPG, PNG, en fazla 10 MB';
/** Presets for callers that are not documents. */
export const IMAGE_JPG_PNG_ACCEPT = 'image/jpeg,image/png';
export const PHOTO_ACCEPT = 'image/jpeg,image/png,image/webp';

/** Per MIME type: label for texts and the extensions used when the browser gives no type. */
const KINDS: Record<string, { label: string; extensions: string[] }> = {
  'application/pdf': { label: 'PDF', extensions: ['.pdf'] },
  'image/jpeg': { label: 'JPG', extensions: ['.jpg', '.jpeg'] },
  'image/png': { label: 'PNG', extensions: ['.png'] },
  'image/webp': { label: 'WebP', extensions: ['.webp'] },
};

export interface DropFileLike { name: string; size: number; type: string }

/** "image/jpeg,image/png" -> ["image/jpeg", "image/png"]. */
export function acceptTypes(accept: string = FILE_DROP_ACCEPT): string[] {
  return accept.split(',').map(t => t.trim()).filter(Boolean);
}

/** ["PDF", "JPG", "PNG"] for an accept string. Unknown types are shown by their MIME subtype. */
export function acceptLabels(accept: string = FILE_DROP_ACCEPT): string[] {
  return acceptTypes(accept).map(t => KINDS[t]?.label ?? t.split('/')[1]?.toUpperCase() ?? t);
}

/** "PDF, JPG veya PNG". */
export function acceptSentence(accept: string = FILE_DROP_ACCEPT, t: TFn = trT): string {
  const labels = acceptLabels(accept);
  return labels.length < 2 ? labels.join('') : t('{list} veya {last}', { list: labels.slice(0, -1).join(', '), last: labels[labels.length - 1] });
}

/** Hint under the tile when the caller gives none: "PDF, JPG, PNG, en fazla 10 MB". */
export function dropHint(accept: string = FILE_DROP_ACCEPT, maxBytes: number = FILE_DROP_MAX_BYTES, t: TFn = trT): string {
  const mb = maxBytes / (1024 * 1024);
  const size = Number.isInteger(mb) ? `${mb} MB` : formatFileSize(maxBytes);
  return t('{types}, en fazla {size}', { types: acceptLabels(accept).join(', '), size });
}

/** Error text for a file the tile must refuse, or null when it is acceptable. The backend sniffs the bytes again. */
export function validateDropFile(file: DropFileLike, maxBytes: number = FILE_DROP_MAX_BYTES, accept: string = FILE_DROP_ACCEPT, t: TFn = trT): string | null {
  if (file.size === 0) return t('Dosya boş.');
  if (file.size > maxBytes) return t('Dosya en fazla {maxBytes} olabilir.', { maxBytes: formatFileSize(maxBytes) });
  const types = acceptTypes(accept);
  const name = file.name.toLowerCase();
  const extensions = types.flatMap(t => KINDS[t]?.extensions ?? []);
  const typeOk = file.type ? types.includes(file.type) : extensions.some(e => name.endsWith(e));
  if (!typeOk) return t('Yalnızca {types} yükleyebilirsiniz.', { types: acceptSentence(accept, t) });
  return null;
}

/** "640 KB", "1,2 MB" (Turkish decimal comma). */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

export function isImageFile(file: Pick<DropFileLike, 'type'>): boolean {
  return file.type === 'image/jpeg' || file.type === 'image/png' || file.type === 'image/webp';
}
