import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/qr-scan.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const { scanMode, frameSize, scanIntervalMs, scanDue, cameraErrorText, CAMERA_TEXT } =
  await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

test('scan mode', () => {
  assert.equal(scanMode(true, true), 'native');
  assert.equal(scanMode(false, true), 'js');
  assert.equal(scanMode(true, false), 'none');
  assert.equal(scanMode(false, false), 'none');
});

test('frame size downscales to 640 and never upscales', () => {
  assert.deepEqual(frameSize(1920, 1080), { width: 640, height: 360 });
  assert.deepEqual(frameSize(1080, 1920), { width: 360, height: 640 });
  assert.deepEqual(frameSize(320, 240), { width: 320, height: 240 });
  assert.deepEqual(frameSize(0, 480), { width: 0, height: 0 });
});

test('throttle', () => {
  assert.equal(scanIntervalMs(), 143);
  assert.equal(scanIntervalMs(0), 1000);
  assert.equal(scanDue(0, 100), false);
  assert.equal(scanDue(0, 150), true);
});

test('camera error texts', () => {
  assert.equal(cameraErrorText('NotAllowedError'), CAMERA_TEXT.denied);
  assert.equal(cameraErrorText('NotFoundError'), CAMERA_TEXT.unavailable);
  assert.equal(cameraErrorText(undefined), CAMERA_TEXT.unavailable);
});
