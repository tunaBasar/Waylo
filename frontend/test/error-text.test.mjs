import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { loadLib } from './_i18n.mjs';

const { ERROR_TEXT, GENERIC_ERROR_TEXT, errorText } = await loadLib('error-text.ts');
const { translate, placeholdersOf } = await loadLib('i18n.ts');
const en = JSON.parse(await readFile(new URL('../src/locales/en.json', import.meta.url), 'utf8'));
const tEn = (s, v) => translate(en, 'en', s, v);

test('every mapped code has an English text with the same placeholders', () => {
  for (const [code, text] of [...Object.entries(ERROR_TEXT), ['GENERIC', GENERIC_ERROR_TEXT]]) {
    assert.ok(typeof en[text] === 'string' && en[text].trim(), `${code}: ${text}`);
    assert.deepEqual(placeholdersOf(en[text]), placeholdersOf(text), code);
  }
});

test('errorText: code first, Turkish keeps the server message, English never shows untranslated server text', () => {
  assert.equal(errorText({ code: 'FARE_CHANGED', message: 'fare changed upstream' }), 'Ücret değişti, lütfen yeniden arama yapın.');
  assert.equal(errorText({ code: 'FARE_CHANGED' }, tEn, 'en'), 'The fare has changed, please search again.');
  assert.equal(errorText({ code: 'SOMETHING', message: 'Sunucunun Türkçe metni' }), 'Sunucunun Türkçe metni');
  assert.equal(errorText({ code: 'SOMETHING', message: 'Sunucunun Türkçe metni' }, tEn, 'en'), en[GENERIC_ERROR_TEXT]);
  assert.equal(errorText({ message: 'Şifre hatalı' }, tEn, 'en'), 'Wrong password');
  assert.equal(errorText(null), GENERIC_ERROR_TEXT);
  assert.equal(errorText(new Error(''), tEn, 'en'), en[GENERIC_ERROR_TEXT]);
});
