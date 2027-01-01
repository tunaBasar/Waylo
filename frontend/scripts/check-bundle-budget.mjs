#!/usr/bin/env node
// HIZ 01.01.2027: first-load JavaScript of the customer pages after `next build` (gzip bytes of the root chunks plus the
// chunks of the page and its layouts, as the page client reference manifest lists them). CI runs it after the build and
// fails when a page grows past its budget. Budgets = measured on 01.01.2027 plus about 15 % air; lower them when a page
// gets lighter, raise one only with a reason in the commit. `--print` lists the current sizes.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const next = path.join(root, '.next');

/** route -> KB gzip (first load JS). */
export const BUDGET_KB = {
  '/(customer)/page': 236,
  '/(customer)/hotels/page': 243,
  '/(customer)/hotels/[id]/page': 243,
  '/(customer)/flights/page': 251,
  '/(customer)/bus/page': 255,
  '/(customer)/turlar/[id]/page': 223,
  '/(customer)/cart/page': 252,
  '/(customer)/orders/page': 284,
};

const gz = new Map();
function gzipKb(file) {
  if (!gz.has(file)) gz.set(file, zlib.gzipSync(fs.readFileSync(path.join(next, file))).length / 1024);
  return gz.get(file);
}

export function firstLoadKb(route) {
  const manifest = path.join(next, 'server/app', route.slice(1) + '_client-reference-manifest.js');
  const ctx = { globalThis: {} };
  vm.runInNewContext(fs.readFileSync(manifest, 'utf8'), ctx);
  const m = Object.values(ctx.globalThis.__RSC_MANIFEST)[0];
  const build = JSON.parse(fs.readFileSync(path.join(next, 'build-manifest.json'), 'utf8'));
  const files = new Set(build.rootMainFiles);
  const key = `[project]/src/app${route}`;
  for (const [entry, list] of Object.entries(m.entryJSFiles)) {
    // the page itself and every layout above it
    if (entry === key || (entry.endsWith('/layout') && key.startsWith(entry.replace(/\/layout$/, '/')))) list.forEach(f => files.add(f));
  }
  return [...files].reduce((s, f) => s + gzipKb(f), 0);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!fs.existsSync(path.join(next, 'build-manifest.json'))) { console.error('no build output: run next build first'); process.exit(2); }
  let bad = 0;
  for (const [route, budget] of Object.entries(BUDGET_KB)) {
    const kb = Math.round(firstLoadKb(route));
    const over = !process.argv.includes('--print') && kb > budget;
    if (over) bad++;
    console.log(`${over ? 'OVER' : 'ok  '} ${route.padEnd(34)} ${String(kb).padStart(4)} KB${process.argv.includes('--print') ? '' : ` / budget ${budget} KB`}`);
  }
  if (bad) { console.error(`${bad} page(s) over the first-load JS budget (scripts/check-bundle-budget.mjs)`); process.exit(1); }
}
