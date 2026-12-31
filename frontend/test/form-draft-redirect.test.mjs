import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// Live run 31.12: a guest's form survives a full page Google sign-in redirect, without identity numbers.
const compile = async (path) => ts.transpileModule(await readFile(new URL(path, import.meta.url), 'utf8'),
  { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const draftJs = await compile('../src/lib/form-draft.ts');
const draftUrl = `data:text/javascript;base64,${Buffer.from(draftJs).toString('base64')}`;
const redirectJs = (await compile('../src/lib/form-draft-redirect.ts')).replace("from './form-draft'", `from '${draftUrl}'`);
const R = await import(`data:text/javascript;base64,${Buffer.from(redirectJs).toString('base64')}`);
const D = await import(draftUrl);

const mem = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k), m }; };
const form = {
  pax: [{ first: 'Ali', last: 'Veli', identityType: 'TCKN', identityNumber: '10000000146', nationality: '' }],
  dpEdits: [{ passportNumber: 'U1234567', passportCountry: 'DE', birthDate: '1990-01-01' }],
  chips: [{ id: 't1', identityNumber: '10000000146' }],
};

test('kept without any identity or passport number, restored once after the reload', () => {
  const s = mem();
  D.dropFormDraft();
  D.saveFormDraft('flight:o1:1||', form);
  R.keepDraftForRedirect(1000, s);
  const stored = s.getItem(R.REDIRECT_DRAFT_KEY);
  assert.doesNotMatch(stored, /10000000146|U1234567/);
  assert.match(stored, /Ali/);
  D.dropFormDraft(); // the page reloaded: memory is empty
  assert.equal(R.restoreDraftAfterRedirect(2000, s), true);
  assert.equal(s.getItem(R.REDIRECT_DRAFT_KEY), null, 'the copy is gone');
  const back = D.takeFormDraft('flight:o1:1||', 'u1');
  assert.equal(back.pax[0].first, 'Ali');
  assert.equal(back.pax[0].identityNumber, '');
  assert.equal(back.dpEdits[0].passportNumber, '');
  assert.equal(back.dpEdits[0].passportCountry, 'DE');
  assert.equal(R.restoreDraftAfterRedirect(3000, s), false, 'only once');
});

test('memory wins when the page did not reload, old copies and logout drop it', () => {
  const s = mem();
  D.dropFormDraft();
  D.saveFormDraft('bus:t1:2', { picked: [{ identityNumber: 'X' }] });
  R.keepDraftForRedirect(0, s);
  assert.equal(R.restoreDraftAfterRedirect(10, s), false);
  assert.deepEqual(D.takeFormDraft('bus:t1:2', 'u1'), { picked: [{ identityNumber: 'X' }] }, 'memory keeps the full form');
  D.saveFormDraft('bus:t1:2', { a: 1 });
  R.keepDraftForRedirect(0, s);
  D.dropFormDraft();
  assert.equal(R.restoreDraftAfterRedirect(R.REDIRECT_DRAFT_MAX_AGE_MS + 1, s), false, 'older than 30 minutes');
  D.saveFormDraft('bus:t1:2', { a: 1 });
  R.keepDraftForRedirect(0, s);
  R.clearRedirectDraft(s);
  assert.equal(s.getItem(R.REDIRECT_DRAFT_KEY), null);
});

test('nothing is stored without a draft', () => {
  const s = mem();
  D.dropFormDraft();
  R.keepDraftForRedirect(0, s);
  assert.equal(s.m.size, 0);
});
