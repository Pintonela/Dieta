import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const load = createRequire(import.meta.url);

/** Estes ficam em volta de todas as telas. Fora do React Compiler, cada toque redesenha as abas todas. */
const AROUND = { 'src/data/orbe-provider.tsx': 'OrbeProvider', 'src/data/live-provider.tsx': 'LiveProvider', 'src/app/treino.tsx': 'LiveScreen' };

test('o que envolve o app continua otimizado pelo React Compiler', () => {
  const { transformSync } = load('@babel/core');
  const compiler = load('babel-plugin-react-compiler');
  for (const [file, name] of Object.entries(AROUND)) {
    const done: string[] = [];
    const logger = { logEvent: (_: unknown, event: { kind: string; fnName?: string }) => { if (event.kind === 'CompileSuccess' && event.fnName) done.push(event.fnName); } };
    transformSync(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'), {
      filename: file, babelrc: false, configFile: false, parserOpts: { plugins: ['typescript', 'jsx'] },
      plugins: [[compiler.default ?? compiler, { panicThreshold: 'none', logger }]],
    });
    assert.ok(done.includes(name), `${name} ficou fora do React Compiler`);
  }
});
