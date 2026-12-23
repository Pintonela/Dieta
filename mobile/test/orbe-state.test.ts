import assert from 'node:assert/strict';
import test from 'node:test';

import { consumedForDate, dayIdOf, localDateKey, parseBackup, parseCloudState, plannedForDay } from '../src/domain/orbe-state.ts';
import { CLOUD_ORIGIN, CLOUD_STATE_URL, isCloudOrigin, isCloudStateUrl } from '../src/data/cloud.ts';

const wednesday = new Date(2026, 11, 23, 12);
const backup = (extra = {}) =>
  JSON.stringify({
    mealsByDay: {
      qua: [{ id: 'cafe', title: 'Café', time: '07:30', items: [
        { name: 'Aveia', qty: '45 g', kcal: 177.3, p: 6, c: 30, g: 4 },
        { name: 'Ovo', qty: '2 ovos', kcal: 147, p: 12.5, c: 0.7, g: 10 },
      ] }],
    },
    ...extra,
  });

test('usa data e dia da semana locais', () => {
  assert.equal(dayIdOf(wednesday), 'qua');
  assert.equal(dayIdOf(new Date(2026, 11, 27)), 'dom');
  assert.equal(localDateKey(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
});

test('soma o planejado', () => {
  const total = plannedForDay(parseBackup(backup()), 'qua');
  assert.ok(Math.abs(total.kcal - 324.3) < 1e-9);
  assert.equal(total.protein, 18.5);
  assert.equal(total.fat, 14);
});

test('conta como consumido só o que foi marcado na própria data', () => {
  const snapshot = parseBackup(backup({
    checks: { 'qua:cafe:0': true, 'qua:cafe:1': true },
    checkDates: { 'qua:cafe:0': '2026-12-23', 'qua:cafe:1': '2026-12-16' },
  }));
  assert.equal(consumedForDate(snapshot, wednesday).kcal, 177.3);
});

test('ignora a avaliação fictícia, ordena por data e preserva dado ausente', () => {
  const { measurements } = parseBackup(backup({ measurements: [
    { id: 'm-init', date: '2027-01-01', weight: 81, bf: 19, waist: 88 },
    { id: 'a', date: '2026-01-10', weight: 80, bf: 18 },
    { id: 'b', date: '2026-02-10', weight: 79, bf: '', waist: 0 },
  ] }));
  assert.deepEqual(measurements.map((entry) => entry.id), ['b', 'a']);
  assert.deepEqual([measurements[0].bodyFat, measurements[0].waist, measurements[1].waist], [null, null, null]);
});

test('não guarda fotos nem exames', () => {
  const stored = JSON.stringify(parseBackup(backup({ photos: ['SEGREDO'], exams: ['SEGREDO'] })));
  assert.doesNotMatch(stored, /SEGREDO/);
});

test('recusa arquivos que não são backup do ORBE', () => {
  assert.throws(() => parseBackup('x'), /JSON válido/);
  assert.throws(() => parseBackup('{}'), /backup do ORBE/);
});

test('lê a resposta da nuvem com os mesmos totais do backup', () => {
  const body = JSON.stringify({ state: JSON.parse(backup()), version: 7 });
  const cloud = parseCloudState(body, wednesday);
  assert.equal(cloud.source, 'cloud');
  assert.deepEqual(plannedForDay(cloud, 'qua'), plannedForDay(parseBackup(backup()), 'qua'));
});

test('explica as falhas da nuvem sem devolver dados', () => {
  assert.throws(() => parseCloudState('<html>'), /não respondeu como esperado/);
  assert.throws(() => parseCloudState('{"error":"Forbidden"}'), /não tem acesso/);
  assert.throws(() => parseCloudState('{"error":"Cloudflare D1 request failed"}'), /indisponível/);
  assert.throws(() => parseCloudState('{"state":null,"version":0}'), /Ainda não há dados/);
});

test('só aceita dados vindos do servidor do ORBE', () => {
  assert.equal(isCloudStateUrl(CLOUD_STATE_URL), true);
  assert.equal(isCloudStateUrl('https://dash.cloudflare.com/login'), false);
  assert.equal(isCloudStateUrl('https://dieta-hevy-proxy.lukaobr45.workers.dev.exemplo.com/api/state'), false);
  assert.equal(isCloudStateUrl('https://exemplo.com/?u=' + CLOUD_STATE_URL), false);
});

test('aceita a mensagem do Android, que traz só a origem', () => {
  assert.equal(isCloudOrigin(CLOUD_ORIGIN), true);
  assert.equal(isCloudOrigin(CLOUD_STATE_URL), true);
  assert.equal(isCloudOrigin('https://dash.cloudflare.com'), false);
  assert.equal(isCloudOrigin(CLOUD_ORIGIN + '.exemplo.com'), false);
});
