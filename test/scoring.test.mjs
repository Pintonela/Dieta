import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  calculateNutritionScore,
  calculateTrainingScore,
  classifyFood,
  getLocalDateKey,
  getWeekdayId
} from '../scoring.mjs';

test('uses local calendar dates for daily and weekday keys', () => {
  const date = new Date(2026, 11, 20, 23, 30);
  assert.equal(getLocalDateKey(date), '2026-12-20');
  assert.equal(getWeekdayId(date), 'dom');
});

test('scores only a complete, classifiable daily food record', () => {
  const result = calculateNutritionScore({
    isComplete: true,
    items: [
      { name: 'Maçã', key: 'maca', grams: 100 },
      { name: 'Tomates', key: 'tomate', grams: 100 },
      { name: 'Feijão Carioca', key: 'feijao', grams: 100 }
    ]
  });

  assert.equal(result.status, 'scored');
  assert.equal(result.score, 75);
  assert.equal(result.fruitVegetableGrams, 200);
  assert.equal(result.fruitVegetablePoints, 25);
  assert.equal(result.beansObserved, true);
  assert.equal(result.fruitVarieties, 1);
});

test('does not turn absent, partial, or unclassifiable food records into zero', () => {
  assert.equal(calculateNutritionScore().status, 'no_data');
  assert.equal(calculateNutritionScore({ items: [{ name: 'Maçã', grams: 100 }] }).status, 'incomplete');

  const unknown = calculateNutritionScore({
    isComplete: true,
    items: [{ name: 'Refeed Noturno (pós-deadlift)', key: 'refeed', grams: 1 }]
  });
  assert.equal(unknown.status, 'unavailable');
  assert.equal(unknown.score, null);
});

test('recognizes the fruit-and-vegetable reference and bean component independently', () => {
  const result = calculateNutritionScore({
    isComplete: true,
    items: [
      { name: 'Abacaxi', key: 'abacaxi', grams: 200 },
      { name: 'Legumes Cozidos', key: 'legumes', grams: 200 },
      { name: 'Lentilha cozida', key: 'feijao', grams: 65 }
    ]
  });
  assert.equal(result.score, 100);
  assert.equal(result.fruitVegetablePoints, 50);
  assert.equal(result.beansPoints, 50);
});

test('classifies plural food labels and leaves missing produce quantities unavailable', () => {
  assert.equal(classifyFood({ name: 'Morangos', key: 'morango' }), 'fruit');
  assert.equal(classifyFood({ name: 'Tomates' }), 'vegetable');

  const missingGrams = calculateNutritionScore({
    isComplete: true,
    items: [{ name: 'Maçã', grams: null }]
  });
  assert.equal(missingGrams.status, 'unavailable');
  assert.equal(missingGrams.score, null);
});

test('counts distinct training days in the rolling seven-day window', () => {
  const now = new Date('2026-12-20T12:00:00');
  const workouts = [
    { startTime: '2026-12-19T13:00:00', durationSeconds: 3600, exercises: [{ sets: 3 }, { sets: 2 }] },
    { startTime: '2026-12-19T18:00:00', durationSeconds: 1200, exercises: [{ sets: 1 }] },
    { startTime: '2026-12-16T13:00:00', durationSeconds: null, exercises: [] },
    { startTime: '2026-12-10T13:00:00', durationSeconds: 3600, exercises: [] }
  ];
  const result = calculateTrainingScore(workouts, { now, isSynced: true });

  assert.equal(result.status, 'meets_reference');
  assert.equal(result.score, 100);
  assert.equal(result.trainingDays, 2);
  assert.equal(result.sessions.length, 3);
  assert.equal(result.durationSeconds, 4800);
  assert.equal(result.exerciseCount, 3);
  assert.equal(result.setCount, 6);
});

test('leaves training score unavailable for missing sync or fewer than two days', () => {
  const now = new Date('2026-12-20T12:00:00');
  const noSync = calculateTrainingScore([], { now });
  const oneDay = calculateTrainingScore(
    [{ startTime: '2026-12-19T13:00:00', exercises: [] }],
    { now, isSynced: true }
  );
  const noSessions = calculateTrainingScore([], { now, isSynced: true });

  assert.equal(noSync.status, 'no_data');
  assert.equal(oneDay.status, 'insufficient_coverage');
  assert.equal(oneDay.score, null);
  assert.equal(noSessions.status, 'insufficient_coverage');
  assert.equal(noSessions.score, null);
});
