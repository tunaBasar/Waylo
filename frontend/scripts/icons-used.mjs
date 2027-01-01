#!/usr/bin/env node
// Icon font subset (HIZ 01.01.2027): material-symbols ships every icon (4 MB woff2, font-display block). The customer site
// uses a few hundred. This script lists every Material Symbols name that appears as a word in src/ (a safe superset: a
// name in a map or a variable counts too) into src/fonts/material-symbols-used.txt. Then build the font with
//   python3 scripts/icon-subset.py
// test/icon-font.test.mjs fails when src/ uses a name the list (and so the font) lacks: run both scripts again.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

export function allIconNames() {
  const src = fs.readFileSync(path.join(root, 'node_modules/material-symbols/index.d.ts'), 'utf8');
  const names = new Set([...src.matchAll(/"([a-z0-9_]+)"/g)].map(m => m[1]));
  // the ligature words of the font itself (written by scripts/icon-subset.py): index.d.ts lacks names such as
  // expand_more, business and free_breakfast, which were then left out of the subset and showed as words
  const lig = path.join(root, 'src/fonts/material-symbols-names.txt');
  if (fs.existsSync(lig)) for (const n of fs.readFileSync(lig, 'utf8').split('\n')) if (n) names.add(n);
  return names;
}

export function usedIconNames(names = allIconNames()) {
  const used = new Set();
  (function walk(d) {
    for (const f of fs.readdirSync(d)) {
      const p = path.join(d, f);
      if (fs.statSync(p).isDirectory()) walk(p);
      else if (/\.(tsx?|css)$/.test(f)) {
        // comments do not render icons (a word like "landscape" in a comment must not grow the font)
        const code = fs.readFileSync(p, 'utf8').replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
        for (const m of code.matchAll(/[a-z0-9_]{2,60}/g)) if (names.has(m[0])) used.add(m[0]);
      }
    }
  })(path.join(root, 'src'));
  return [...used].sort();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const list = usedIconNames();
  fs.writeFileSync(path.join(root, 'src/fonts/material-symbols-used.txt'), list.join('\n') + '\n');
  console.log(`${list.length} icon names`);
}
