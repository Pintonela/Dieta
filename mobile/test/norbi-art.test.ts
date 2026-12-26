import assert from 'node:assert/strict';
import test from 'node:test';

import { drawFace, drawLogo, drawNorbi, SCENES, type Mood } from '../src/domain/norbi-art.ts';

const MOODS: Mood[] = ['oi', 'forte', 'festa', 'fogo', 'duvida', 'dorme', 'bravo', 'gelado'];

test('todas as emoções e cenas do Norbi viram um desenho completo, de corpo inteiro e só de rosto', () => {
  const drawings = [...MOODS.map((mood) => drawNorbi({ mood, id: 'x' })), ...SCENES.map((scene) => drawNorbi({ scene, id: 'x' })), ...MOODS.map((mood) => drawFace({ mood, id: 'x' })), drawLogo({ id: 'x', background: ['#000', '#fff'] })];
  for (const svg of drawings) {
    assert.doesNotMatch(svg, /NaN|undefined|Infinity/);
    for (const [, id] of svg.matchAll(/url\(#(\w+)\)/g)) assert.ok(svg.includes(`id="${id}"`), id);
  }
  assert.equal(new Set(drawings).size, 22);
});

test('o corpo do Norbi é o mesmo em todas as emoções', () => {
  const shell = (mood: Mood) => /<path d="([^"]*)" fill="url\(#xcapa\)"/.exec(drawNorbi({ mood, id: 'x' }))?.[1];
  assert.ok(shell('oi'));
  assert.equal(new Set(MOODS.map(shell)).size, 1);
});
