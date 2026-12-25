import assert from 'node:assert/strict';
import test from 'node:test';

import { hasNewVersion } from '../src/domain/app-version.ts';

const page = (...names: string[]) => names.map((name) => `<script src="/_expo/static/js/web/${name}.js" defer></script>`).join('');

test('avisa só quando a página publicada traz arquivos diferentes', () => {
  const running = 'https://norbi.example/_expo/static/js/web/entry-aaa.js\nhttps://norbi.example/_expo/static/js/web/__common-bbb.js';
  assert.equal(hasNewVersion(running, page('__common-bbb', 'entry-aaa')), false);
  assert.equal(hasNewVersion(running, page('__common-bbb', 'entry-ccc')), true);
  assert.equal(hasNewVersion(`${running}\n/_expo/static/js/web/extra-ddd.js`, page('__common-bbb', 'entry-aaa')), false);
});

test('sem ter o que comparar, não avisa', () => {
  assert.equal(hasNewVersion('', page('entry-aaa')), null);
  assert.equal(hasNewVersion('/_expo/static/js/web/entry-aaa.js', '<html>Entrar</html>'), null);
});
