import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../dieta_evolu_o_recomposi_o_corporal.html', import.meta.url), 'utf8');

test('assessment workspace exposes independent measurements and optional fields', () => {
  assert.match(html, /id="openAssessmentBtn"/);
  assert.match(html, /id="assessmentWorkspace"/);
  assert.match(html, /data-assessment-input="height"/);
  assert.match(html, /data-assessment-input="abdomen"/);
  assert.match(html, /data-assessment-input="neck"/);
  assert.match(html, /data-assessment-input="hip"/);
  assert.match(html, /data-assessment-input="triceps"/);
  assert.match(html, /data-assessment-input="armRelaxed"/);\n  assert.match(html, /data-assessment-input="armyWaist1"/);\n  assert.match(html, /data-assessment-input="armyWaist2"/);\n  assert.match(html, /data-assessment-input="armyWaist3"/);
  assert.doesNotMatch(html.match(/<form id="measurementForm"[\s\S]*?<\/form>/)?.[0] || '', /\brequired\b/);
});

test('assessment UI separates Navy, Army WHtR, skinfold and manual/DXA methods', () => {
  for (const method of ['navy','army','jp3','jp7','manual']) {
    assert.ok(html.includes(`value="${method}"`), `missing method ${method}`);
  }
  assert.match(html, /WHtR, não é % gordura/);
  assert.match(html, /não percentual de gordura/);
});

test('assessment workspace uses focused visual hierarchy and a prominent primary action', () => {
  assert.match(html, /\.assessment-launch/);
  assert.match(html, /\.primary-action/);
  assert.match(html, /\.assessment-preview/);
  assert.match(html, /Composição corporal/);
});
