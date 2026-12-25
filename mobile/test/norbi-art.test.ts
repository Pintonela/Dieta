import assert from 'node:assert/strict';
import test from 'node:test';

import { drawNorbi, SCENES, stageOf, type Mood, type Stage } from '../src/domain/norbi-art.ts';

test('todas as fases e humores do Norbi viram um desenho completo', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 8].map(stageOf), [1, 1, 2, 2, 3, 3, 4, 4]);
  const seen = new Set<string>();
  for (const stage of [1, 2, 3, 4] as Stage[]) {
    for (const mood of ['oi', 'forte', 'festa', 'fogo', 'duvida', 'dorme', 'bravo', 'gelado'] as Mood[]) {
      const svg = drawNorbi({ mood, stage, id: 'x' });
      assert.doesNotMatch(svg, /NaN|undefined|Infinity/);
      for (const [, id] of svg.matchAll(/url\(#(\w+)\)/g)) assert.ok(svg.includes(`id="${id}"`), id);
      seen.add(svg);
    }
  }
  for (const scene of SCENES) for (const stage of [1, 2, 3, 4] as Stage[]) {
    const svg = drawNorbi({ scene, stage, id: 'x' });
    assert.doesNotMatch(svg, /NaN|undefined|Infinity/);
    seen.add(svg);
  }
  assert.equal(seen.size, 52);
});
