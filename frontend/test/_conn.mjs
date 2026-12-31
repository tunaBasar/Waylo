import { readFile } from 'node:fs/promises';

/** The real connectionErrorText of lib/api.ts as plain JS source, for tests that load a lib file without its './api' import. */
export async function connStub() {
  const src = await readFile(new URL('../src/lib/api.ts', import.meta.url), 'utf8');
  const fn = /export function connectionErrorText[\s\S]*?\n}\n/.exec(src)[0].replace('export ', '');
  const msg = /export const SERVICE_UNAVAILABLE_MESSAGE = .*\n/.exec(src)[0].replace('export ', '');
  // api.ts passes its sentences through apiText (page language); the tests read the Turkish source
  return 'const apiText = text => text;\n' + msg + fn.replace(/\(err: unknown\): string \| null/, '(err)')
    .replace(/\(err && typeof err === 'object' \? err : null\) as \{[^}]*\} \| null/, '(err && typeof err === \'object\' ? err : null)');
}
