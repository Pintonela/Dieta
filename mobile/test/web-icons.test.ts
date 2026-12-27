import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

const at = (name: string) => new URL(`../public/${name}`, import.meta.url);
const text = (name: string) => readFileSync(at(name), 'utf8');

test('todo ícone citado pela versão do navegador existe', () => {
  const page = [...text('index.html').matchAll(/<link rel="[^"]*(?:icon|manifest)"[^>]*href="\/([^"]+)"/g)].map(([, name]) => name);
  const manifest = JSON.parse(text('norbi-n.webmanifest')) as { icons: { src: string }[] };
  const notices = [...text('avisos.js').matchAll(/'\/([^']+\.png)'/g)].map(([, name]) => name);
  const names = [...page, ...manifest.icons.map(({ src }) => src.slice(1)), ...notices, 'favicon.ico'];
  assert.equal(page.length, 3);
  for (const name of names) assert.ok(existsSync(at(name)), name);
});
