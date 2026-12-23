import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../dieta_evolu_o_recomposi_o_corporal.html', import.meta.url), 'utf8');

test('evolution workspace exposes clear shortcuts for each subject', () => {
  const nav = html.match(/<nav class="progress-section-nav"[\s\S]*?<\/nav>/)?.[0] || '';
  assert.ok(nav, 'evolution topic navigation should exist');
  for (const [label, target] of [
    ['Visão geral', 'progressMetricsSection'],
    ['Composição', 'bodyGoalSection'],
    ['Medidas', 'assessmentLaunchSection'],
    ['Histórico', 'measurementHistorySection'],
    ['Fotos', 'progressPhotosSection']
  ]) {
    assert.match(nav, new RegExp('href="#' + target + '"'));
    assert.match(html, new RegExp('id="' + target + '"'));
    assert.ok(nav.includes('>' + label + '</a>'), 'missing shortcut ' + label);
  }
  assert.match(nav, /id="progressNavHevyButton"/);
  assert.match(nav, />Treinos<\/button>/);
  assert.match(html, /progressNavHevyButton'\)\.addEventListener\('click', \(\) => switchTab\('treinos'\)/);
  assert.match(html, /id="tab-treinos"/);
});

test('evolution shortcuts keep the existing overview and Hevy view containers', () => {
  assert.match(html, /id="progressoOverview"/);
  assert.match(html, /id="progressoHevy"/);
  assert.match(html, /id="openHevyWorkoutsButton"/);
  assert.match(html, /id="backToProgressButton"/);
  assert.match(html, /function switchProgressoView\(view\)/);
});

test('evolution navigation remains usable on mobile and keyboard', () => {
  assert.match(html, /\.progress-section-nav \{ position:sticky/);
  assert.match(html, /overflow-x:auto/);
  assert.match(html, /min-height:36px/);
  assert.match(html, /:focus-visible/);
  assert.match(html, /scroll-margin-top:132px/);
});

test('More subcategories describe their actual contents', () => {
  assert.match(html, /Painel &amp; dados/);
  assert.match(html, /Nutrição &amp; exames/);
  assert.match(html, /id="resumo-visao"/);
  assert.match(html, /id="resumo-observacoes"/);
});

test('planning workspace exposes shortcuts for day, targets, copying and saved templates', () => {
  const nav = html.match(/<nav class="planning-section-nav"[\s\S]*?<\/nav>/)?.[0] || '';
  assert.ok(nav, 'planning topic navigation should exist');
  for (const [label, target] of [
    ['Dia', 'planningDaySection'],
    ['Metas', 'macroTargetsCard'],
    ['Copiar dieta', 'planningCopySection'],
    ['Modelos salvos', 'savedDietTemplatesCard']
  ]) {
    assert.match(nav, new RegExp('href="#' + target + '"'));
    assert.match(html, new RegExp('id="' + target + '"'));
    assert.ok(nav.includes('>' + label + '</a>'), 'missing planning shortcut ' + label);
  }
  assert.match(html, /Dia e configuração da dieta/);
  assert.match(html, /Copiar dieta para outro dia/);
  assert.match(html, /Modelos de dieta salvos/);
  assert.match(html, /\.planning-section-nav \{ position:sticky/);
});
