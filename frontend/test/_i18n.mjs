import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const transpile = src => ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const dataUrl = js => `data:text/javascript;base64,${Buffer.from(js).toString('base64')}`;

let i18nUrl;
let shortDateUrl;
/** lib/short-date.ts is import-free: tests point './short-date' at its data: URL. */
export async function rewireShortDate(js) {
  shortDateUrl ??= dataUrl(transpile(await readFile(new URL('../src/lib/short-date.ts', import.meta.url), 'utf8')));
  return js.replace(/from\s+['"](?:\.\/short-date|@\/lib\/short-date)['"]/g, `from '${shortDateUrl}'`);
}
/** DECISIONS-3112-CONTRACT 9.3: lib files import `t` helpers from './i18n'; a data: module cannot resolve that, so point it at a data: URL. */
export async function rewireI18n(js) {
  i18nUrl ??= dataUrl(transpile(await readFile(new URL('../src/lib/i18n.ts', import.meta.url), 'utf8')));
  return rewireShortDate(js.replace(/from\s+['"](?:\.\/i18n|@\/lib\/i18n)['"]/g, `from '${i18nUrl}'`));
}

/** Transpiles a lib file (path relative to frontend/src/lib) and imports it, with its i18n import resolved. */
export async function loadLib(name) {
  const src = await readFile(new URL(`../src/lib/${name}`, import.meta.url), 'utf8');
  return import(dataUrl(await rewireI18n(transpile(src))));
}
