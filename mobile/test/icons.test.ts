import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

import { iconsIn } from '../scripts/icones-usados.mjs';

test('todo ícone usado está na fonte reduzida do navegador', () => {
  const kept = new Set<string>(JSON.parse(readFileSync(new URL('../assets/fonts/norbi-icones.json', import.meta.url), 'utf8')));
  const missing = iconsIn(new URL('../src/', import.meta.url), readdirSync, readFileSync).filter((name: string) => !kept.has(name));
  assert.deepEqual(missing, [], 'Rode `npm run icones`.');
});
