import assert from 'node:assert/strict';
import test from 'node:test';

import { buildWriteScript } from '../src/data/cloud-write.ts';
import { runTask } from '../src/domain/web-task.ts';

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

test('uma gravação que passou do prazo não volta depois para gravar', async () => {
  let release = () => {};
  const writes: string[] = [];
  const got: { type: string; error?: string }[] = [];
  const send = (_path: string, options: RequestInit) => new Promise<Response>((done, fail) => {
    options.signal!.addEventListener('abort', () => fail(new Error('abort')));
    if (options.method && options.method !== 'GET') writes.push(options.method);
    release = () => done(Response.json({ version: 1, state: {} }));
  });
  runTask(buildWriteScript([], undefined), 10, send, (result) => got.push(result as { type: string }));
  await wait(30);
  release();
  await wait(10);
  assert.deepEqual(got, [{ type: 'failed', status: 0, error: 'timeout' }]);
  assert.deepEqual(writes, []);
});

test('desistir corta o pedido e não avisa; terminar avisa uma vez', async () => {
  const got: unknown[] = [];
  const signals: AbortSignal[] = [];
  const cancel = runTask("fetch('/x').catch(() => window.ReactNativeWebView.postMessage('{}'))", 1000, (_path, { signal }) => {
    signals.push(signal!);
    return new Promise((_, fail) => signal!.addEventListener('abort', () => fail(new Error('abort'))));
  }, (result) => got.push(result));
  cancel();
  await wait(5);
  assert.equal(signals[0].aborted, true);
  assert.deepEqual(got, []);
  runTask("window.ReactNativeWebView.postMessage('1'); window.ReactNativeWebView.postMessage('2')", 1000, async () => new Response(), (result) => got.push(result));
  assert.deepEqual(got, [1]);
});
