import assert from 'node:assert/strict';
import test from 'node:test';
import { kitchenMeasure } from '../src/domain/measures.ts';

test('medida de cozinha é aproximada e não inventa quando não conhece', () => {
  assert.equal(kitchenMeasure('arroz', 100), 'cerca de 4 colheres de sopa cheias');
  assert.equal(kitchenMeasure('feijao', 155), 'cerca de 1 e meia concha média');
  assert.equal(kitchenMeasure('macarrao', 55), 'cerca de meio pegador');
  assert.equal(kitchenMeasure('azeite', 5), 'cerca de 1 colher de chá');
  assert.equal(kitchenMeasure('arroz', 340), 'cerca de 4 escumadeiras cheias');
  assert.equal(kitchenMeasure('frango', 130), 'cerca de 1 filé grande');
  assert.equal(kitchenMeasure('batataDoce', 100), null);
  assert.equal(kitchenMeasure('arroz', null), null);
});
