import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// Compile theme.ts (no imports) and import it via a data: URL, like the other lib tests.
async function mod() {
  const source = await readFile(new URL('../src/lib/theme.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

const m = await mod();

test('storage key matches the app', () => {
  assert.equal(m.THEME_STORAGE_KEY, 'waylo_theme');
});

test('parsePreference defaults to light', () => {
  assert.equal(m.parsePreference(null), 'light');
  assert.equal(m.parsePreference(undefined), 'light');
  assert.equal(m.parsePreference(''), 'light');
  assert.equal(m.parsePreference('garbage'), 'light');
  assert.equal(m.parsePreference('DARK'), 'light');
});

test('parsePreference keeps known values', () => {
  assert.equal(m.parsePreference('light'), 'light');
  assert.equal(m.parsePreference('dark'), 'dark');
  assert.equal(m.parsePreference('system'), 'system');
});

test('resolveScheme: explicit choice ignores the device', () => {
  assert.equal(m.resolveScheme('light', true), 'light');
  assert.equal(m.resolveScheme('dark', false), 'dark');
});

test('resolveScheme: system follows the device', () => {
  assert.equal(m.resolveScheme('system', true), 'dark');
  assert.equal(m.resolveScheme('system', false), 'light');
});

// Runs the inline head script against a fake document/window.
function runInit(stored, prefersDark, { throwOnRead = false } = {}) {
  const attrs = {};
  const style = {};
  const document = { documentElement: { setAttribute: (k, v) => { attrs[k] = v; }, style } };
  const localStorage = { getItem: () => { if (throwOnRead) throw new Error('blocked'); return stored; } };
  const window = { matchMedia: () => ({ matches: prefersDark, addEventListener: () => {} }) };
  new Function('window', 'document', 'localStorage', m.THEME_INIT_SCRIPT)(window, document, localStorage);
  return { theme: attrs['data-theme'], colorScheme: style.colorScheme };
}

test('init script: nothing stored is light, even on a dark device', () => {
  assert.deepEqual(runInit(null, true), { theme: 'light', colorScheme: 'light' });
});

test('init script: dark and system', () => {
  assert.equal(runInit('dark', false).theme, 'dark');
  assert.equal(runInit('system', true).theme, 'dark');
  assert.equal(runInit('system', false).theme, 'light');
});

test('init script: unreadable storage falls back to light', () => {
  assert.equal(runInit('dark', true, { throwOnRead: true }).theme, 'light');
});
