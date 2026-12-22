import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../dieta_evolu_o_recomposi_o_corporal.html', import.meta.url), 'utf8');

test('primary navigation groups the app by user task', () => {
  assert.match(html, /<nav aria-label="Navegação principal"/);
  const nav = html.match(/<nav aria-label="Navegação principal"[\s\S]*?<\/nav>/)?.[0] || '';
  for (const [tab, label] of [
    ['plano', 'Hoje'],
    ['planejamento', 'Planejar'],
    ['progresso', 'Evolução'],
    ['resumo', 'Mais']
  ]) {
    assert.match(nav, new RegExp('data-tab="' + tab + '"'));
    assert.ok(nav.includes('>' + label + '</button>'), 'missing navigation label ' + label);
    assert.match(nav, new RegExp('aria-label="[^"]+'));
    assert.match(html, new RegExp('id="tab-' + tab + '"'));
  }
  assert.equal((nav.match(/data-tab=/g) || []).length, 4, 'navigation should remain focused on four primary destinations');
});

test('secondary navigation clarifies the content grouped under More', () => {
  assert.match(html, /id="resumoSubVisaoBtn"[\s\S]*?Painel/);
  assert.match(html, /id="resumoSubObsBtn"[\s\S]*?Nutrição &amp; referências/);
  assert.match(html, /id="resumo-visao"/);
  assert.match(html, /id="resumo-observacoes"/);
  assert.match(html, /Nutrição e referências/);
});

test('bottom navigation respects mobile safe areas and narrow screens', () => {
  assert.match(html, /padding-bottom: max\(8px, env\(safe-area-inset-bottom\)\)/);
  assert.match(html, /@media\(max-width:380px\)/);
  assert.match(html, /min-width:0; min-height:50px/);
});
