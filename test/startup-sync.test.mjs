import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../dieta_evolu_o_recomposi_o_corporal.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

function extractFunction(name) {
  const start = html.indexOf(`    function ${name}(`);
  assert.ok(start >= 0, `função ${name} não encontrada`);
  const end = html.indexOf('\n    }\n', start);
  assert.ok(end > start, `fim da função ${name} não encontrado`);
  return html.slice(start, end + 7);
}

function renderDistribution(measurements) {
  const names = ['macroEnergyDistribution', 'getLatestAssessmentWeight', 'getMacroSettings', 'calculateMacroGramTargets', 'renderObsMacroDistribution'];
  const container = { innerHTML: '' };
  const run = new Function('state', 'document', 'DAYS_META', 'getDayMeals', 'calcDayMacros', 'fmt',
    `${names.map(extractFunction).join('\n')}\nrenderObsMacroDistribution();`);
  run(
    { measurements, macroSettingsByDay: { seg: { kcal: 2000, proteinPerKg: 2, carbsPercent: 43, fatPercent: 25 } } },
    { getElementById: () => container },
    [{ id: 'seg', name: 'Segunda-feira' }],
    () => [],
    () => ({ p: 150, c: 200, g: 60, kcal: 1940 }),
    (n, d = 2) => Number(n).toFixed(d)
  );
  return container.innerHTML;
}

test('macro distribution renders targets from the current settings format', () => {
  const output = renderDistribution([{ date: '2026-01-01', weight: 80 }]);
  assert.match(output, />160\.0 g<\/p><p[^>]*>32\.0%</);
  assert.match(output, />215\.0 g<\/p><p[^>]*>43\.0%</);
  assert.match(output, />55\.6 g<\/p><p[^>]*>25\.0%</);
  assert.doesNotMatch(output, /NaN|undefined/);
});

test('macro distribution shows an unknown protein target without a recorded weight', () => {
  assert.match(renderDistribution([]), />—<\/p><p[^>]*>Sem peso registrado</);
});

test('a rendering failure does not prevent cloud and Hevy synchronization from starting', () => {
  const marker = "    window.addEventListener('DOMContentLoaded', () => {\n      bindEvents();";
  const start = html.indexOf(marker);
  const end = html.indexOf('\n    });\n', start);
  assert.ok(start >= 0 && end > start);
  const calls = [];
  const step = name => () => { calls.push(name); };
  const window = { ORBE_NUTRI_BRIDGE: {}, addEventListener: (_, handler) => handler() };
  const boot = new Function('window', 'document', 'state', 'console', 'setInterval', 'HEVY_SYNC_INTERVAL_MS',
    'bindEvents', 'initializeCompactPanels', 'renderPlano', 'renderProgresso', 'renderResumo', 'switchTab', 'initializeCloudSync', 'syncHevyWorkouts',
    `${extractFunction('runRenderSteps')}\n${html.slice(start, end + 9)}`);
  boot(window, { addEventListener() {} }, {}, { error: step('error') }, () => {}, 1,
    step('bind'), step('panels'), step('plano'), step('progresso'), () => { throw new Error('falha simulada'); },
    step('tab'), step('cloud'), step('hevy'));
  assert.deepEqual(calls, ['bind', 'panels', 'plano', 'progresso', 'error', 'tab', 'cloud', 'hevy']);
});
