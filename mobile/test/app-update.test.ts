import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { buildManifest, DOWNLOADS, manifestName, nativeChanges } from '../scripts/atualizacao.mjs';
import { NEWS } from '../src/domain/news.ts';

const read = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const make = (text: string, createdAt = '2026-12-25T12:00:00.000Z', live: object | null = null) => buildManifest({
  launch: { key: 'entry-1', ext: 'hbc', bytes: Buffer.from(text) }, files: [{ key: 'abc', ext: 'png', bytes: Buffer.from('x') }], runtime: '1', createdAt, config: { version: '1.3.0' }, live,
});

test('a descrição da atualização segue o formato do expo-updates', () => {
  const manifest = make('codigo');
  assert.match(manifest.id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(manifest.launchAsset.url, `${DOWNLOADS}/entry-1.hbc`);
  assert.match(manifest.launchAsset.hash, /^[\w-]{43}$/);
  assert.equal(manifest.assets[0].fileExtension, '.png');
  assert.notEqual(manifest.id, make('outro').id);
});

test('conteúdo igual ao do ar não vira atualização; voltar a uma versão antiga, sim', () => {
  const [old, later] = [make('a'), '2026-12-27T12:00:00.000Z'];
  const same = make('a', later, old);
  assert.deepEqual([same.id, same.createdAt], [old.id, old.createdAt]);
  // O celular guarda a data da primeira vez que viu um id: com o id repetido, ele ficaria preso na versão com defeito.
  const back = make('a', later, make('b', '2026-12-26T12:00:00.000Z'));
  assert.notEqual(back.id, old.id);
  assert.equal(back.createdAt, later);
  assert.notEqual(make('a', later).id, old.id);
});

test('o app procura a atualização da própria versão nativa', () => {
  const { runtimeVersion, updates, plugins, android } = read('../app.json').expo;
  const kept = read('../nativo.json');
  assert.equal(updates.url, `${DOWNLOADS}/${manifestName(runtimeVersion)}`);
  assert.equal(kept.runtime, runtimeVersion, 'Rode `node scripts/app-atualizacao.mjs nativo` ao gerar o APK.');
  assert.deepEqual(kept.config, { plugins, permissions: android.permissions }, 'Permissão ou plugin novo pede APK novo e `runtimeVersion` maior.');
});

test('peça nativa nova ou de outra versão impede a atualização', () => {
  assert.deepEqual(nativeChanges({ a: '1' }, { a: '1' }), []);
  assert.equal(nativeChanges({ a: '1', b: '1' }, { a: '2', c: '1' }).length, 3);
});

test('novidades em ordem, da mais nova para a mais antiga', () => {
  const dates = NEWS.map(({ date }) => date);
  assert.deepEqual(dates, [...dates].sort().reverse());
});
