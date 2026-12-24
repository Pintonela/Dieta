import assert from 'node:assert/strict';
import { test } from 'node:test';

import { firstAndLast, measuredOn, parseImage, parsePhotos, photoDays, timeBetween } from '../src/domain/photos.ts';
import type { Measurement } from '../src/domain/orbe-state.ts';

const photo = (id: string, date: string) => ({ id, date, from: 'app' as const });

test('compara a primeira foto com a mais recente, em qualquer ordem', () => {
  const photos = [photo('b', '2026-06-01'), photo('c', '2026-12-01'), photo('a', '2026-01-01'), photo('c2', '2026-12-01')];
  assert.deepEqual([firstAndLast(photos)?.before.id, firstAndLast(photos)?.after.id], ['a', 'c']);
  assert.equal(firstAndLast([photo('c', '2026-12-01'), photo('c2', '2026-12-01')]), null);
  assert.deepEqual(photoDays(photos).map(({ date, photos: list }) => [date, list.length]), [['2026-12-01', 2], ['2026-06-01', 1], ['2026-01-01', 1]]);
});

test('descarta item inválido e só usa a avaliação do mesmo dia', () => {
  assert.equal(parsePhotos(JSON.stringify({ photos: [photo('a', '2026-01-01'), null, { id: 'x' }] })).length, 1);
  assert.throws(() => parsePhotos('{}'));
  assert.equal(parseImage('{"image":"https://example.com/a.jpg"}'), null);
  const measurements = [{ id: 'm', date: '2026-01-02', weight: 80 }] as unknown as Measurement[];
  assert.equal(measuredOn(measurements, '2026-01-01'), null);
  assert.equal(measuredOn(measurements, '2026-01-02')?.weight, 80);
});

test('diz o tempo entre as fotos em palavras simples', () => {
  assert.equal(timeBetween('2026-01-01', '2026-01-02'), '1 dia');
  assert.equal(timeBetween('2026-01-01', '2026-07-01'), '6 meses');
  assert.equal(timeBetween('2026-01-01', '2027-01-01'), '12 meses');
  assert.equal(timeBetween('2024-01-01', '2026-02-01'), '2 anos e 1 mês');
});
