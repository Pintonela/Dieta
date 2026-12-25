import assert from 'node:assert/strict';
import test from 'node:test';

import { createAssessment, toMeasurement } from '../src/domain/assessment.ts';
import { readGoal } from '../src/domain/diet.ts';
import { finalForm } from '../src/domain/first-assessment.ts';
import { parseHelp, parseVersions, troubleOf } from '../src/domain/help.ts';
import { goalProblem, healthOf, kcalFloor, MIN_KCAL, needsCare, pickHealth, readHealth } from '../src/domain/safety.ts';

test('a meta nunca fica abaixo do piso nem do metabolismo basal', () => {
  assert.deepEqual([kcalFloor(null), kcalFloor(900), kcalFloor(1650.2)], [MIN_KCAL, MIN_KCAL, 1651]);
  const goal = (kcal: string, person = {}) => readGoal({ kcal, protein: '1', fat: '25' }, 60, '2026-12-25', person);
  assert.throws(() => goal('800'), /menos de 1\.200/);
  assert.throws(() => goal('1500', { tmb: 1600 }), /menos de 1\.600/);
  assert.equal(goal('1700', { tmb: 1600 }).kcal, 1700);
});

test('gravidez e transtorno alimentar não aceitam comer menos do que se gasta', () => {
  for (const health of [['pregnancy'], ['eating', 'medicine']]) assert.match(goalProblem(1800, { tmb: 1400, get: 2000, health })!, /menos do que você gasta/);
  assert.equal(goalProblem(2000, { tmb: 1400, get: 2000.4, health: ['pregnancy'] }), null);
  assert.equal(goalProblem(1800, { tmb: 1400, get: 2000, health: ['none'] }), null);
});

test('resposta de saúde: vazio não é "nada disso", e a última resposta continua protegendo', () => {
  assert.deepEqual(readHealth('eating,inventado'), ['eating']);
  assert.deepEqual([pickHealth(['eating'], ['eating', 'none']), pickHealth(['none'], ['none', 'medicine']), pickHealth(['none'], [])], [['none'], ['medicine'], []]);
  assert.deepEqual([needsCare([]), needsCare(['none']), needsCare(['condition'])], [false, false, true]);
  const saved = toMeasurement(createAssessment(finalForm({ date: '25/12/2026', weight: '70', health: 'eating' }), new Date(2026, 11, 25, 12)).record);
  assert.equal(saved.focus?.health, 'eating');
  assert.deepEqual(healthOf([{ focus: { health: '' } }, saved]), ['eating']);
  assert.deepEqual(healthOf([{}]), []);
});

test('o pedido de ajuda não leva o texto do erro', () => {
  const error = new TypeError('peso 82,5 inválido');
  error.stack = 'TypeError: peso 82,5 inválido\n    at MealCard (index.js:1:2)';
  assert.deepEqual(troubleOf('/treino', error), { screen: '/treino', error: 'TypeError em MealCard' });
  assert.equal(troubleOf('/', 'texto solto').error, 'Error');
  assert.throws(() => parseHelp('{}'), /inválida/);
  assert.deepEqual(parseVersions('{"current":3,"versions":[{"version":1,"savedAt":"x"},{}]}').versions, [{ version: 1, savedAt: 'x' }]);
});
