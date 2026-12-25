import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { TOPICS, versionOf, VERSIONS } from '../src/domain/how-to.ts';

test('reconhece iPhone, iPad que se diz Mac, computador e app Android', () => {
  assert.equal(versionOf('web', 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)', 5), 'iphone');
  assert.equal(versionOf('web', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5), 'iphone');
  assert.equal(versionOf('web', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0), 'navegador');
  assert.equal(versionOf('web', 'Mozilla/5.0 (Linux; Android 16)', 5), 'navegador');
  assert.equal(versionOf('android'), 'android');
});

test('só o iPhone ensina a pôr na tela de início, e todo botão abre uma tela que existe', () => {
  assert.deepEqual(Object.entries(VERSIONS).filter(([, { steps }]) => steps).map(([id]) => id), ['iphone']);
  for (const { open } of TOPICS) {
    const name = open.path === '/' ? 'index' : open.path.slice(1);
    assert.ok(existsSync(new URL(`../src/app/${name}.tsx`, import.meta.url)) || existsSync(new URL(`../src/app/(tabs)/${name}.tsx`, import.meta.url)), open.path);
  }
});
