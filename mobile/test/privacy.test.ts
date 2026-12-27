import assert from 'node:assert/strict';
import test from 'node:test';

import { ageFrom, typeDate, asksConsent, copyParts, isAccepted, parseConsent, photoIds, TERMS_VERSION } from '../src/domain/privacy.ts';

test('só vale o aceite da versão atual do termo', () => {
  assert.equal(isAccepted(parseConsent('{"version":null,"acceptedAt":null}')), false);
  assert.equal(isAccepted({ version: TERMS_VERSION - 1, acceptedAt: null }), false);
  assert.equal(isAccepted(parseConsent(`{"version":${TERMS_VERSION},"acceptedAt":"2026-12-25T12:00:00.000Z"}`)), true);
  for (const body of ['null', '[]', '{"error":"x"}', '<html>']) assert.throws(() => parseConsent(body));
});

test('o termo aparece antes de usar a conta, mas nunca impede ler, baixar, apagar ou sair', () => {
  for (const path of ['/consentimento', '/privacidade', '/conectar', '/conta', '/bem-vindo']) assert.equal(asksConsent(path, false), false, path);
  for (const path of ['/', '/treinos', '/avaliar']) assert.equal(asksConsent(path, false), true, path);
  assert.deepEqual([asksConsent('/', true), asksConsent('/primeira', true)], [false, true]);
});

test('a cópia junta nuvem, aparelho e fotos em um arquivo válido', () => {
  const cloud = '{"app":"Norbi","data":{"evolution_photos":[{"photo_id":"a"},{"photo_id":"b"}]}}';
  assert.deepEqual(photoIds(cloud), ['a', 'b']);
  assert.throws(() => photoIds('{"error":"x"}'));
  const file = JSON.parse(copyParts(cloud, { corpo: '{"x":1}', compras: 'solto', vazio: null }, [{ id: 'a', image: '1' }, { id: 'b', image: '2' }]).join(''));
  assert.deepEqual(file.aparelho, { corpo: { x: 1 }, compras: 'solto' });
  assert.equal(file.fotos.length, 2);
  assert.equal(file.nuvem.app, 'Norbi');
});

test('idade pela data de nascimento, sem aceitar data que não existe', () => {
  const now = new Date(2026, 11, 27);
  assert.deepEqual(['27/12/2008', '28/12/2008', '05/03/1990'].map((date) => ageFrom(date, now)), [18, 17, 36]);
  for (const wrong of ['', '31/02/1990', '05/03/90', '01/01/2030', '01/01/1800']) assert.equal(ageFrom(wrong, now), null, wrong);
  assert.deepEqual(['0', '0503', '05031990', '05/03/19901'].map(typeDate), ['0', '05/03', '05/03/1990', '05/03/1990']);
});
