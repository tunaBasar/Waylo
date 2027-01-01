#!/usr/bin/env node
// DECISIONS-3112-CONTRACT 9.1: lists customer texts of web and app, which of them still lack an English entry in
// locales/en.json, which are not wrapped in t() yet, texts built from parts, and screens that show a server message.
//
//   node scripts/i18n-check.mjs                  summary for web and app
//   node scripts/i18n-check.mjs --app web|app    one side only
//   node scripts/i18n-check.mjs --list missing   every text without translation ("unwrapped", "patterns", "server", "stale" too)
//   node scripts/i18n-check.mjs --json out.json  every collected text with its files (input for translating)
//   node scripts/i18n-check.mjs --strict         exit 1 when a wrapped text has no entry, en.json has a problem or a
//                                                customer .tsx shows Turkish text and never uses the helper ("no helper")
//
// Partner and admin screens stay Turkish (9.3) and are not scanned.

import { createRequire } from 'node:module';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(fileURLToPath(import.meta.url), '..', '..');
const ts = createRequire(join(ROOT, 'frontend', 'package.json'))('typescript');

const TR_LETTER = /[çğıöşüÇĞİÖŞÜ]/;

const SIDES = {
  web: {
    base: join(ROOT, 'frontend', 'src'),
    dict: join(ROOT, 'frontend', 'src', 'locales', 'en.json'),
    include: [/^app\/\(customer\)\//, /^app\/(login|register|forgot-password|reset-password|verify|verify-email-sent)\//,
      /^app\/(layout|not-found)\.tsx$/, /^components\//, /^lib\//],
    exclude: [/^components\/(admin|partner|panel)\//, /^components\/packages\/panel\//, /^components\/SurfaceShell\.tsx$/,
      /^lib\/(admin|partner|panel|org-|reconciliation|payout-profile|automation|publication-|calendar-bulk|catalog-form-errors|curated-packages-panel|withholding|tax-rates|commission|bulk-prices|hotel-reports|own-sales|business-money|bus-seat-plan|legal-texts)/,
      // partner screens and the binding legal drafts stay Turkish (9.3, 9.4)
      /^components\/(car\/ReturnForm|partner\/|isletme\/)/, /^lib\/country\.ts$/,
      /^lib\/i18n\.ts$/, /^lib\/fx\.ts$/, /^locales\//],
  },
  app: {
    base: join(ROOT, 'mobile', 'src'),
    dict: join(ROOT, 'mobile', 'src', 'locales', 'en.json'),
    include: [/^app\//, /^components\//, /^features\//, /^theme\//, /^api\//, /^i18n\//],
    exclude: [/^i18n\/(i18n|fx)\.ts$/, /^locales\//],
  },
};

/**
 * Customer .tsx files that may hold Turkish text without ever using the helper (useT, a `t: TFn` parameter or trT).
 * Everything else with a Turkish letter in its code fails --strict (31.12: "Sepete ekle" stayed Turkish that way).
 * Layouts whose only Turkish is the metadata title pass by themselves: DocumentTitle translates the tab title.
 */
const NO_HELPER_OK = {
  web: [
    [/^app\/layout\.tsx$/, 'root layout: title by DocumentTitle, the description is for Turkish search engines'],
    [/^app\/\(customer\)\/(bus|ucus)\/yolcu-aydinlatma\/page\.tsx$/, 'privacy notice: Turkish is binding (9.4), TurkishBindingNote says so'],
    [/^components\/tours\/(TourEditor|DepartureEdit)\.tsx$/, 'tour and departure editors of the partner and admin panels (9.3)'],
    [/^lib\/auth\.tsx$/, 'fallback messages; every caller shows them through errorText(err, t, lang, ...)'],
    [/^components\/support\/DisputeCaseFile\.tsx$/, 'D134 dispute case file of the admin and partner support pages (Turkish panels)'],
    [/^components\/bus\/BusEnds\.tsx$/, 'takes t from the caller: the customer plan passes the translator, the company plan stays Turkish'],
    [/^components\/legal\/LegalSections\.tsx$/, 'its texts go through LegalT; MERSİS is the name of the company register'],
  ],
  app: [],
};

/** Partner or panel files a customer file imports only for text-free parts (so the import check does not pull them in). */
const IMPORT_OK = {
  web: [
    [/^components\/partner\/ui\.tsx$/, '/yardim takes inputClass only; the Turkish is in NoHotelSelected of the hotel panel'],
    [/^components\/panel\/index\.tsx$/, 'OrderInvoiceBlock takes Field and inputClass only; Field shows the label its caller passes'],
  ],
  app: [],
};

/** True when the file shows Turkish text (outside comments and the metadata title of a layout) and never uses the helper. */
function withoutHelper(src, rel) {
  // pageMetadata (lib/seo-server) translates its title and description with the same dictionary
  if (!rel.endsWith('.tsx') || /\buseT\s*\(|\bTFn\b|\btrT\b|\bpageMetadata\s*\(/.test(src)) return false;
  let code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
  if (/(^|\/)layout\.tsx$/.test(rel)) code = code.replace(/\btitle:\s*(\{[^}]*\}|'[^']*'|"[^"]*")/g, '');
  return TR_LETTER.test(code);
}

/** JSX attributes and call targets whose strings are code, not text. */
const CODE_ATTRS = new Set(['className', 'href', 'id', 'key', 'type', 'name', 'role', 'icon', 'style', 'src', 'autoComplete',
  'inputMode', 'htmlFor', 'method', 'target', 'rel', 'testID', 'nativeID', 'pathname', 'as', 'mode', 'variant', 'size', 'tone',
  'keyboardType', 'textContentType', 'autoCapitalize', 'returnKeyType', 'pointerEvents', 'resizeMode', 'contentFit', 'lang',
  'enterKeyHint', 'accept', 'capture', 'form', 'pattern', 'colorScheme', 'iconName', 'route', 'screen', 'kind', 'status']);
const CODE_CALLS = /^(console\.\w+|require|import|cn|clsx|fetch|api\.\w+|\w+Api\.\w+|.*\.(get|post|put|patch|del|delete|getItem|setItem|removeItem|querySelector(All)?|addEventListener|removeEventListener|startsWith|endsWith|includes|split|replace|replaceAll|match|test|indexOf|join|padStart|toLocaleString|toLocaleDateString|toLocaleTimeString|push|navigate|replace|setParams|searchParams\.\w+|has|getAll|set|append|closest|matchMedia)|router\.\w+|encodeURIComponent|new Date|Date\.parse|RegExp|Intl\.\w+|URLSearchParams|useLocalSearchParams|jest\.\w+|expect|describe|it|test)$/;

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { if (name !== 'node_modules' && name !== '__tests__') walk(p, out); }
    else if (/\.(tsx?|jsx?)$/.test(name) && !/\.(test|spec|d)\.(tsx?|jsx?)$/.test(name)) out.push(p);
  }
  return out;
}

function looksLikeText(s, fromJsx) {
  const v = s.trim();
  if (!v || !/\p{L}/u.test(v)) return false;
  if (/^(https?:|mailto:|tel:|\/|#|\.|@)/.test(v)) return false;
  if (/^[A-Z0-9_]+$/.test(v) && !TR_LETTER.test(v)) return false; // CODES
  if (/^[a-z][\w-]*(\.[\w-]+)+$/.test(v)) return false; // dotted keys
  if (/^[\w-]+(\s+[\w:/\[\]().%#-]+)*$/.test(v) && /(^|\s)[a-z0-9]+(-[a-z0-9\[\]./%#]+)+(\s|$)|:/.test(v) && !TR_LETTER.test(v)) return false; // class lists
  if (TR_LETTER.test(v)) return true;
  if (fromJsx) return /[A-Za-z]{2}/.test(v) && !/^[a-z][a-z0-9_]*$/.test(v); // icon names are lowercase_words
  if (/^Bearer /.test(v)) return false;
  // No Turkish letter: a capitalised word followed by more words, or a known short word list.
  return /^[A-ZÇĞİÖŞÜ][a-zçğıöşü]+(\s+\S+)+/.test(v) || /^[A-ZÇĞİÖŞÜ][a-zçğıöşü]{2,}[.!?:]?$/.test(v) && !/^[A-Z][a-z]+[A-Z]/.test(v);
}

function calleeName(call) {
  return call.expression.getText().replace(/\s+/g, '');
}

/** Name for a ${...} part: the last identifier of the expression ("item.nights" gives "nights"), or "value". */
function partName(expr, used) {
  const ids = expr.getText().match(/[A-Za-z_]\w*/g) ?? [];
  let base = ids.filter(x => !['length', 'toString', 'trim', 'toFixed', 'String', 'Number', 'format'].includes(x)).pop() ?? 'value';
  base = base.replace(/^_+/, '') || 'value';
  let name = base;
  for (let i = 2; used.has(name); i++) name = `${base}${i}`;
  used.add(name);
  return name;
}

function scanFile(file, rel) {
  const src = readFileSync(file, 'utf8');
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const found = []; // { text, line, wrapped, kind }
  const server = [];
  const add = (node, text, kind, wrapped) => {
    const line = sf.getLineAndCharacterOfPosition(node.getStart()).line + 1;
    found.push({ text, line, wrapped, kind });
  };
  const isWrapped = node => {
    const p = node.parent;
    return p && ts.isCallExpression(p) && ((p.arguments[0] === node && /(^|\.)(t|trT)$/.test(calleeName(p)))
      || (p.arguments[2] === node && calleeName(p) === 'translate'));
  };
  const codeContext = node => {
    for (let p = node.parent, depth = 0; p && depth < 4; p = p.parent, depth++) {
      if (ts.isImportDeclaration(p) || ts.isExportDeclaration(p) || ts.isExternalModuleReference(p)) return true;
      if (ts.isJsxAttribute(p)) {
        const n = p.name.getText();
        return CODE_ATTRS.has(n) || n.startsWith('data-') || n === 'aria-controls' || n === 'aria-describedby' || n === 'aria-labelledby';
      }
      if (ts.isCallExpression(p) && depth < 2 && CODE_CALLS.test(calleeName(p))) return true;
      if (ts.isPropertyAssignment(p) && p.name === node) return true;
      if (ts.isElementAccessExpression(p) && p.argumentExpression === node) return true;
      if (ts.isBinaryExpression(p) && [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken,
        ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken].includes(p.operatorToken.kind)) return true;
      if (ts.isCaseClause(p) && p.expression === node) return true;
      if (ts.isLiteralTypeNode(p)) return true;
      if (ts.isPropertyAssignment(p) && /^(icon|href|route|pathname|testID|key|id|className|code|status|kind|type|tone)$/.test(p.name.getText())) return true;
    }
    return false;
  };
  const visit = node => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      if (isWrapped(node) || (!codeContext(node) && looksLikeText(node.text, false))) add(node, node.text.trim(), 'string', isWrapped(node));
    } else if (ts.isTemplateExpression(node)) {
      if (!codeContext(node)) {
        const used = new Set();
        let text = node.head.text;
        for (const span of node.templateSpans) text += `{${partName(span.expression, used)}}${span.literal.text}`;
        const plain = text.replace(/\{\w+\}/g, '');
        if (looksLikeText(plain, false) && !/^\s*$/.test(plain)) add(node, text.trim(), 'pattern', false);
      }
    } else if (ts.isJsxText(node)) {
      const v = node.text.replace(/\s+/g, ' ').trim();
      if (v && looksLikeText(v, true)) add(node, v, 'jsx', false);
    } else if (ts.isPropertyAccessExpression(node) && node.name.text === 'message'
      && /^(e|err|error|ex|res|r|response|result|data|body)$/.test(node.expression.getText())) {
      const line = sf.getLineAndCharacterOfPosition(node.getStart()).line + 1;
      server.push({ line, code: src.split('\n')[line - 1].trim().slice(0, 140) });
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  // JSX text split by elements ("<b>{n}</b> gece") is listed as a pattern of its parent element
  return { found, server };
}

function scanSide(name) {
  const side = SIDES[name];
  const all = walk(side.base).map(f => ({ f, rel: relative(side.base, f).split(sep).join('/') }));
  const files = all.filter(({ rel }) => side.include.some(r => r.test(rel)) && !side.exclude.some(r => r.test(rel)));
  // A partner-named file that a customer file imports is shown to customers too (D137: /yardim imported
  // components/partner/BusinessHelp and lib/partner-help, and 44 texts stayed Turkish unseen). Follow '@/' imports.
  const byRel = new Map(all.map(x => [x.rel, x]));
  const seen = new Set(files.map(x => x.rel));
  for (let i = 0; i < files.length; i++) {
    if ((NO_HELPER_OK[name] ?? []).some(([re]) => re.test(files[i].rel))) continue; // Turkish panel editors
    for (const [, spec] of readFileSync(files[i].f, 'utf8').matchAll(/from\s+['"]@\/([^'"]+)['"]/g)) {
      const hit = ['.tsx', '.ts', '/index.tsx', '/index.ts'].map(e => spec + e).find(r => byRel.has(r));
      if (hit && !(IMPORT_OK[name] ?? []).some(([re]) => re.test(hit)) && !seen.has(hit) && !/^(locales\/|lib\/(i18n|fx)\.ts$)/.test(hit)) { seen.add(hit); files.push(byRel.get(hit)); }
    }
  }
  let dict = {};
  try { dict = JSON.parse(readFileSync(side.dict, 'utf8')); } catch { /* no dictionary yet */ }
  const texts = new Map(); // text -> { kinds:Set, files:Set, wrapped:boolean }
  const unwrapped = [];
  const patterns = [];
  const server = [];
  const noHelper = [];
  for (const { f, rel } of files) {
    if (withoutHelper(readFileSync(f, 'utf8'), rel) && !(NO_HELPER_OK[name] ?? []).some(([re]) => re.test(rel))) noHelper.push(rel);
    const r = scanFile(f, rel);
    for (const x of r.found) {
      const e = texts.get(x.text) ?? { kinds: new Set(), files: new Set(), wrapped: false };
      e.kinds.add(x.kind); e.files.add(rel); e.wrapped ||= x.wrapped;
      texts.set(x.text, e);
      if (!x.wrapped) unwrapped.push(`${rel}:${x.line}  ${x.text}`);
      if (x.kind === 'pattern') patterns.push(`${rel}:${x.line}  ${x.text}`);
    }
    for (const s of r.server) server.push(`${rel}:${s.line}  ${s.code}`);
  }
  const missing = [...texts.keys()].filter(k => !Object.prototype.hasOwnProperty.call(dict, k)).sort();
  const missingWrapped = missing.filter(k => texts.get(k).wrapped);
  const stale = Object.keys(dict).filter(k => !texts.has(k)).sort();
  return { name, files: files.length, texts, dict, missing, missingWrapped, unwrapped, patterns, server, stale, noHelper };
}

const args = process.argv.slice(2);
const opt = k => { const i = args.indexOf(k); return i >= 0 ? (args[i + 1] ?? '') : null; };
const only = opt('--app');
const list = opt('--list');
const jsonOut = opt('--json');
const strict = args.includes('--strict');

const { dictionaryProblems } = await import(`data:text/javascript;base64,${Buffer.from(ts.transpileModule(
  readFileSync(join(ROOT, 'frontend', 'src', 'lib', 'i18n.ts'), 'utf8'),
  { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText).toString('base64')}`);

let failed = false;
const dump = {};
const scans = {};
const scan = name => (scans[name] ??= scanSide(name));

// --sync-app: a text found on web and app is translated once, in the web file; copy those entries into the app file.
// --merge-web file.json: adds or replaces web entries from a JSON object (a reviewed batch of translations), sorted.
if (opt('--merge-web')) {
  const add = JSON.parse(readFileSync(opt('--merge-web'), 'utf8'));
  const web = scan('web');
  const merged = { ...web.dict, ...add };
  const sorted = Object.fromEntries(Object.entries(merged).sort(([a], [b]) => a.localeCompare(b, 'tr')));
  writeFileSync(SIDES.web.dict, `${JSON.stringify(sorted, null, 2)}\n`);
  console.log(`merge-web: ${Object.keys(add).length} entries`);
  web.dict = sorted;
  web.missing = [...web.texts.keys()].filter(k => !Object.prototype.hasOwnProperty.call(sorted, k)).sort();
  web.missingWrapped = web.missing.filter(k => web.texts.get(k).wrapped);
  web.stale = Object.keys(sorted).filter(k => !web.texts.has(k)).sort();
}
if (args.includes('--prune-web')) {
  // Removes web entries no code uses any more (a key renamed while wrapping).
  const web = scan('web');
  const kept = Object.fromEntries(Object.entries(web.dict).filter(([k]) => web.texts.has(k)));
  writeFileSync(SIDES.web.dict, `${JSON.stringify(kept, null, 2)}\n`);
  console.log(`prune-web: ${web.stale.length} unused entries removed`);
  web.dict = kept; web.stale = [];
}
if (args.includes('--sync-app')) {
  const web = scan('web');
  const app = scan('app');
  const out = { ...app.dict };
  let copied = 0;
  for (const k of app.texts.keys()) {
    if (web.texts.has(k) && Object.prototype.hasOwnProperty.call(web.dict, k) && JSON.stringify(out[k]) !== JSON.stringify(web.dict[k])) {
      out[k] = web.dict[k]; copied++;
    }
  }
  const sorted = Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b, 'tr')));
  writeFileSync(SIDES.app.dict, `${JSON.stringify(sorted, null, 2)}\n`);
  app.dict = sorted;
  app.missing = [...app.texts.keys()].filter(k => !Object.prototype.hasOwnProperty.call(sorted, k)).sort();
  app.missingWrapped = app.missing.filter(k => app.texts.get(k).wrapped);
  console.log(`sync-app: ${copied} shared entries copied from the web file`);
}

for (const name of only ? [only] : ['web', 'app']) {
  const r = scan(name);
  const otherDict = JSON.parse(readFileSync(SIDES[name === "web" ? "app" : "web"].dict, "utf8"));
  const problems = dictionaryProblems(r.dict, otherDict);
  const withTr = [...r.texts.keys()].filter(k => TR_LETTER.test(k)).length;
  console.log(`${name}: ${r.files} files, ${r.texts.size} texts (${withTr} with Turkish letters), ${Object.keys(r.dict).length} entries`);
  console.log(`  without translation ${r.missing.length} (wrapped ${r.missingWrapped.length}), not wrapped ${r.unwrapped.length} places,`
    + ` built from parts ${r.patterns.length}, server messages shown ${r.server.length}, unused entries ${r.stale.length}, dictionary problems ${problems.length},`
    + ` no helper ${r.noHelper.length}`);
  const lists = { missing: r.missing, unwrapped: r.unwrapped, patterns: r.patterns, server: r.server, stale: r.stale, problems, 'no-helper': r.noHelper };
  // app-only: app texts that the web does not have (those are translated in the app file); with "missing" only the open ones
  if (name === 'app' && (list === 'app-only' || list === 'app-only-missing')) {
    const web = scan('web');
    lists[list] = [...r.texts.keys()].filter(k => !web.texts.has(k))
      .filter(k => list === 'app-only' || !Object.prototype.hasOwnProperty.call(r.dict, k)).sort((a, b) => a.localeCompare(b, 'tr'));
  }
  if (list) for (const line of lists[list] ?? []) console.log(`  ${line}`);
  else {
    for (const p of problems.slice(0, 20)) console.log(`  ! ${p}`);
    for (const f of r.noHelper) console.log(`  ! Turkish text without the helper (useT): ${f}`);
    if (strict) for (const k of r.missingWrapped) console.log(`  ! no English entry (${name}): ${k}`);
  }
  if (strict && (r.missingWrapped.length || problems.length || r.noHelper.length)) failed = true;
  if (jsonOut) dump[name] = Object.fromEntries([...r.texts].sort(([a], [b]) => a.localeCompare(b, 'tr'))
    .map(([k, v]) => [k, { kinds: [...v.kinds], files: [...v.files].slice(0, 3), translated: k in r.dict }]));
}
if (jsonOut) writeFileSync(jsonOut, JSON.stringify(dump, null, 1));
process.exit(failed ? 1 : 0);
