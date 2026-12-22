import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../dieta_evolu_o_recomposi_o_corporal.html', import.meta.url), 'utf8');

test('saved diet templates are normalized and capped when loading persisted state', () => {
  assert.match(html, /savedDietTemplates:\s*Array\.isArray\(parsed\.savedDietTemplates\)[\s\S]{0,260}\.slice\(0,\s*50\)/);
  assert.match(html, /previousTemplates\.length\s*>=\s*50/);
});

test('applying a template snapshots consumption history and selected days for undo', () => {
  const applyStart = html.indexOf("const applyTemplateButton = document.getElementById('applySavedDietTemplateBtn')");
  const deleteStart = html.indexOf("const deleteTemplateButton = document.getElementById('deleteSavedDietTemplateBtn')", applyStart);
  assert.ok(applyStart >= 0 && deleteStart > applyStart);
  const apply = html.slice(applyStart, deleteStart);
  for (const field of ['checks', 'checkDates', 'planningDay', 'selectedDay']) {
    assert.match(apply, new RegExp(field + ':'));
    assert.match(apply, new RegExp(field + ': previous\\.' + field));
  }
  assert.match(apply, /state\.planningDay\s*=\s*targetDay/);
  assert.match(apply, /state\.selectedDay\s*=\s*targetDay/);
  assert.match(apply, /key\.startsWith\(targetDay\s*\+\s*':'\)/);
  assert.match(apply, /checks:\s*Object\.fromEntries\(Object\.entries\(state\.checks/);
  assert.match(apply, /checkDates:\s*Object\.fromEntries\(Object\.entries\(state\.checkDates/);
});

test('reverting a template restores consumption history and rolls back safely on save failure', () => {
  const start = html.indexOf("const revertButton = document.getElementById('revertMacroDietBtn')");
  const end = html.indexOf('function renderPlanning()', start);
  assert.ok(start >= 0 && end > start);
  const revert = html.slice(start, end);
  assert.match(revert, /Object\.assign\(state\.checks, JSON\.parse\(JSON\.stringify\(undo\.checks/);
  assert.match(revert, /Object\.assign\(state\.checkDates, JSON\.parse\(JSON\.stringify\(undo\.checkDates/);
  assert.match(revert, /state\.macroDietBaseByDay\[dayId\]\s*=\s*currentBase/);
  assert.match(revert, /state\.checks\s*=\s*currentChecks/);
  assert.match(revert, /state\.checkDates\s*=\s*currentCheckDates/);
});

test('saving a template refuses state payloads near the Cloudflare D1 worker limit', () => {
  assert.match(html, /new TextEncoder\(\)\.encode\(serializedState\)\.length/);
  assert.match(html, /stateBytes\s*>\s*1750000/);
  assert.match(html, /Exclua modelos antigos antes de salvar outro/);
});
