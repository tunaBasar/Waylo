import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function load() {
  const source = await readFile(new URL('../src/lib/email-verification.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

test('verifyEmailSentPath encodes the email', async () => {
  const { verifyEmailSentPath } = await load();
  assert.equal(verifyEmailSentPath('a+b@x.com'), '/verify-email-sent?email=a%2Bb%40x.com');
});

test('isEmailNotVerified matches only AuthError with the code', async () => {
  const { AuthError, isEmailNotVerified, EMAIL_NOT_VERIFIED } = await load();
  assert.equal(isEmailNotVerified(new AuthError('x', EMAIL_NOT_VERIFIED)), true);
  assert.equal(isEmailNotVerified(new AuthError('x')), false);
  assert.equal(isEmailNotVerified(new Error('x')), false);
});

test('verifiedLoginPath points to login with a message', async () => {
  const { verifiedLoginPath } = await load();
  assert.match(verifiedLoginPath(), /^\/login\?message=/);
});

// D72 code screens
test('verifyPath opens the code screen with the e-mail and a safe next', async () => {
  const { verifyPath } = await load();
  assert.equal(verifyPath('a+b@x.com'), '/verify?email=a%2Bb%40x.com');
  assert.equal(verifyPath('a@x.com', '/hotels'), '/verify?email=a%40x.com&next=%2Fhotels');
  assert.equal(verifyPath('a@x.com', '//evil.com'), '/verify?email=a%40x.com');
});

test('fillCodeBoxes: a pasted 6-digit code (also "123 456") fills every box', async () => {
  const { fillCodeBoxes } = await load();
  const empty = ['', '', '', '', '', ''];
  assert.deepEqual(fillCodeBoxes(empty, 3, '123456'), { boxes: ['1', '2', '3', '4', '5', '6'], focus: 5 });
  assert.deepEqual(fillCodeBoxes(empty, 0, '123 456').boxes, ['1', '2', '3', '4', '5', '6']);
});

test('fillCodeBoxes: typing a digit moves on, non-digits are ignored, delete clears the box', async () => {
  const { fillCodeBoxes } = await load();
  assert.deepEqual(fillCodeBoxes(['', '', '', '', '', ''], 0, '7'), { boxes: ['7', '', '', '', '', ''], focus: 1 });
  assert.deepEqual(fillCodeBoxes(['7', '', '', '', '', ''], 1, 'a').boxes, ['7', '', '', '', '', '']);
  assert.deepEqual(fillCodeBoxes(['7', '8', '', '', '', ''], 1, ''), { boxes: ['7', '', '', '', '', ''], focus: 1 });
});

test('normalizeCode keeps 6 digits', async () => {
  const { normalizeCode } = await load();
  assert.equal(normalizeCode(' 12-34 5678'), '123456');
});

test('cooldownSeconds reads the 429 CODE_RESEND_TOO_SOON wait, otherwise null', async () => {
  const { AuthError, cooldownSeconds, CODE_RESEND_TOO_SOON } = await load();
  assert.equal(cooldownSeconds(new AuthError('bekleyin', CODE_RESEND_TOO_SOON, 37)), 37);
  assert.equal(cooldownSeconds(new AuthError('bekleyin', CODE_RESEND_TOO_SOON)), 60);
  assert.equal(cooldownSeconds(new AuthError('x', 'CODE_INVALID')), null);
  assert.equal(cooldownSeconds(new Error('x')), null);
});
