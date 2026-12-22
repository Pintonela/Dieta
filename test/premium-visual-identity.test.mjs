import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../dieta_evolu_o_recomposi_o_corporal.html', import.meta.url), 'utf8');

test('premium dark visual identity defines the approved palette and dark color scheme', () => {
  assert.match(html, /--app-bg:\s*#17121f/i);
  assert.match(html, /--app-purple:\s*#7654a8/i);
  assert.match(html, /--app-gold:\s*#c5a15b/i);
  assert.match(html, /--app-jade:\s*#32866a/i);
  assert.match(html, /color-scheme:\s*dark/i);
});

test('premium visual overrides preserve accessible focus and reduced-motion behavior', () => {
  assert.match(html, /button:focus-visible[\s\S]{0,220}outline:\s*2px solid var\(--app-gold\)/);
  assert.match(html, /prefers-reduced-motion:\s*no-preference/);
  assert.match(html, /prefers-reduced-motion:\s*reduce/);
});

test('visual refresh keeps the existing app navigation and primary sections intact', () => {
  for (const id of ['tab-plano', 'tab-planejamento', 'tab-progresso', 'tab-resumo', 'daySelector', 'mealsContainer']) {
    assert.ok(html.includes(`id="${id}"`), `missing existing app element: ${id}`);
  }
});
