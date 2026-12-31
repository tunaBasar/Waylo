import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// Live 31.12: a guest's booking form survives the sign-in, in memory only (src/lib/form-draft.ts).
const source = await readFile(new URL('../src/lib/form-draft.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const { dropFormDraft, formDraftKey, formDraftUserChanged, peekFormDraftKey, saveFormDraft, takeFormDraft } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

test('web and app keep one identical draft module', async () => {
  const twin = await readFile(new URL('../../mobile/src/features/formDraft.ts', import.meta.url), 'utf8');
  assert.equal(twin, source);
});

test('the draft never touches storage or the URL', () => {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(code, /localStorage|sessionStorage|AsyncStorage|SecureStore|location|URLSearchParams/);
});

test('a guest draft goes back once to whoever signs in, only for its own key', () => {
  dropFormDraft();
  const key = formDraftKey('flight', 'off_1', '2|5|');
  saveFormDraft(key, { pax: ['Ali'] }, null);
  assert.equal(takeFormDraft(key, null), null, 'nothing while still a guest');
  assert.equal(takeFormDraft(formDraftKey('flight', 'off_2', '2|5|'), 'u1'), null, 'another offer never gets it');
  assert.equal(takeFormDraft(formDraftKey('flight', 'off_1', '1||'), 'u1'), null, 'another party never gets it');
  assert.deepEqual(takeFormDraft(key, 'u1'), { pax: ['Ali'] });
  assert.equal(takeFormDraft(key, 'u1'), null, 'restored once');
});

test('a user draft goes only back to that user, another user drops it (both directions)', () => {
  const key = formDraftKey('bus', 't1:1:3', '');
  saveFormDraft(key, 'A', 'userA');
  assert.equal(takeFormDraft(key, 'userB'), null);
  assert.equal(takeFormDraft(key, 'userA'), null, 'dropped once B signed in');
  saveFormDraft(key, 'B', 'userB');
  formDraftUserChanged('userA');
  assert.equal(peekFormDraftKey(), null);
  saveFormDraft(key, 'B', 'userB');
  formDraftUserChanged('userB');
  assert.equal(takeFormDraft(key, 'userB'), 'B');
});

test('logout and adding to the cart drop the draft', () => {
  const key = formDraftKey('flight', 'off_1', '1||');
  saveFormDraft(key, 1, null);
  formDraftUserChanged(null);
  assert.equal(peekFormDraftKey(), null, 'logout');
  saveFormDraft(key, 1, null);
  dropFormDraft(formDraftKey('flight', 'other', '1||'));
  assert.equal(peekFormDraftKey(), key, 'another key keeps it');
  dropFormDraft(key);
  assert.equal(peekFormDraftKey(), null, 'in the cart');
});
