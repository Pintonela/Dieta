import assert from 'node:assert/strict';
import test from 'node:test';

import { parseTrouble } from '../src/domain/help.ts';

test('a falha guardada vale por 2 dias, e conteúdo estranho é ignorado', () => {
  const now = Date.parse('2026-01-10T12:00:00Z');
  const kept = JSON.stringify({ screen: '/treino', error: 'TypeError em Card', at: '2026-01-09T12:00:00Z' });
  assert.equal(parseTrouble(kept, now)?.screen, '/treino');
  assert.equal(parseTrouble(kept, now + 2 * 86_400_000), null);
  assert.equal(parseTrouble('{"screen":1}', now), null);
  assert.equal(parseTrouble(null, now), null);
});
