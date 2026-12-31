import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import test from 'node:test';

// A number field whose min is not a multiple of its step refuses whole numbers ("nearest valid values are 1199.01 and 1200.01").
const ROOTS = ['../src/app/partner/', '../src/app/admin/'];

async function files(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = new URL(e.name + (e.isDirectory() ? '/' : ''), dir);
    if (e.isDirectory()) out.push(...await files(p));
    else if (e.name.endsWith('.tsx')) out.push(p);
  }
  return out;
}

const attr = (tag, name) => {
  const m = tag.match(new RegExp(`\\b${name}=(?:\\{\\s*"?([^}"\\s]+)"?\\s*\\}|"([^"]+)")`));
  return m ? (m[1] ?? m[2]) : undefined;
};

function fits(min, step) {
  if (min === undefined || step === 'any') return true;
  const s = step === undefined ? 1 : Number(step);
  const r = Math.round(Number(min) / s);
  return Math.abs(r * s - Number(min)) < 1e-9;
}

test('every number input of partner and admin panels has a min that fits its step', async () => {
  const bad = [];
  for (const root of ROOTS) {
    for (const f of await files(new URL(root, import.meta.url))) {
      const src = await readFile(f, 'utf8');
      for (const m of src.matchAll(/<input\b[^>]*type="number"[^>]*>/gs)) {
        const min = attr(m[0], 'min'), step = attr(m[0], 'step');
        if (min && /^[-\d.]+$/.test(min) && !fits(min, step)) bad.push(`${f.pathname}: min=${min} step=${step}`);
      }
      for (const m of src.matchAll(/numberField\('(\w+)',\s*'[^']*',\s*'[^']*',\s*'([^']*)'(?:,\s*'([^']*)')?\)/g)) {
        if (!fits(m[2], m[3])) bad.push(`${f.pathname}: ${m[1]} min=${m[2]} step=${m[3]}`);
      }
    }
  }
  assert.deepEqual(bad, []);
});

test('the check itself catches the car price slip', () => {
  assert.equal(fits('0.01', undefined), false);
  assert.equal(fits('0.01', '0.01'), true);
  assert.equal(fits('0', '0.01'), true);
  assert.equal(fits('18', undefined), true);
});
