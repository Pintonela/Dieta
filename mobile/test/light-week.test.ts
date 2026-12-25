import assert from 'node:assert/strict';
import { test } from 'node:test';

import { activeWeek, asksReason, decide, droppedExercises, endLight, lighten, lightTarget, muscleWeek, NO_LIGHT, parseLight, startLight, usualSets } from '../src/domain/light-week.ts';
import { startEmpty } from '../src/domain/live-workout.ts';
import { adviseLoad } from '../src/domain/load-advice.ts';
import type { Workout } from '../src/domain/workouts.ts';

const now = new Date(2026, 11, 24, 20);
const at = (days: number) => new Date(2026, 11, 24 - days, 12).toISOString();
const set = (type: any, weightKg: number | null = 80, reps = 10) => ({ type, weightKg, reps, distanceMeters: null, durationSeconds: null, rpe: null });
const exercise = (id: string, count: number, weight = 80) => ({ title: id, templateId: id, sets: count + 1, details: [set('warmup', 20), ...Array.from({ length: count }, () => set('normal', weight))] });
const workout = (days: number, exercises: any[]): Workout => ({ id: `w${days}`, startTime: at(days), title: 'T', durationSeconds: 60, exercises });
const muscles: Record<string, string> = { supino: 'chest', crucifixo: 'chest', rosca: 'biceps', esteira: 'cardio' };
const muscleOf = ({ templateId }: any) => muscles[templateId] ?? null;

test('soma as séries da semana por músculo, sem aquecimento nem cardio', () => {
  const { rows, unknown } = muscleWeek([workout(1, [exercise('supino', 4), exercise('rosca', 3), exercise('esteira', 1), exercise('estranho', 2)]), workout(4, [exercise('crucifixo', 7)]), workout(9, [exercise('supino', 9)])], muscleOf, now);
  assert.deepEqual(rows.map(({ muscle, sets, level }) => [muscle, sets, level]), [['chest', 11, 'bom'], ['biceps', 3, 'pouco']]);
  assert.match(rows[1].note, /outros exercícios/);
  assert.equal(unknown, 2);
});

test('a semana leve corta pela metade, com piso de 6, e vale por 7 dias', () => {
  assert.deepEqual([4, 6, 8, 12, 20].map(lightTarget), [4, 6, 6, 6, 10]);
  const list = [workout(1, [exercise('supino', 6), exercise('rosca', 4)]), workout(3, [exercise('supino', 6)]), workout(15, [exercise('supino', 12), exercise('rosca', 4)])];
  assert.deepEqual([...usualSets(list, muscleOf, now)], [['chest', 12], ['biceps', 4]]);
  const state = parseLight(JSON.stringify(startLight(list, muscleOf, now)));
  assert.deepEqual(state.week, { from: '2026-12-24', until: '2026-12-30', shares: { supino: 0.5, rosca: 1 } });
  assert.ok(activeWeek(state, new Date(2026, 11, 30, 23)));
  assert.equal(activeWeek(state, new Date(2026, 11, 31)), null);
  assert.equal(endLight(state, now).week, null);
  assert.deepEqual([parseLight('{'), parseLight(null)], [NO_LIGHT, NO_LIGHT]);
});

test('tira séries do fim, guarda aquecimento, cuidado e cardio, e mantém a carga', () => {
  const item = (templateId: string, types: string[], extra: object = {}): any => ({ templateId, title: templateId, fields: ['weight', 'reps'], restSeconds: 90, last: [set('normal', 80, 12)],
    sets: types.map((type) => ({ type, done: false, hint: '', weight: '80', reps: '10', distance: '', duration: '' })), ...extra });
  const normal = ['normal', 'normal', 'normal'];
  const live = { ...startEmpty(now), exercises: [item('supino', ['warmup', ...normal]), item('novo', normal), item('rosca', normal), item('ombro', normal, { care: 'ombro' }), item('esteira', ['normal'], { fields: ['duration'] })] };
  const light = lighten(live, { from: '', until: '', shares: { supino: 0.5, rosca: 1 } });
  assert.deepEqual(light.exercises.map(({ sets }) => sets.length), [3, 1, 3, 3, 1]);
  assert.equal(lighten(live, null), live);
  const advice = adviseLoad(light.exercises[2], now)!;
  assert.deepEqual([advice.move, advice.weight], ['keep', 80]);
  assert.match(advice.why, /Semana leve/);
});

const days = (loads: [number, number][]) => loads.map(([day, weight]) => workout(day, [exercise('supino', 3, weight), exercise('rosca', 3, weight)]));

test('só pergunta quando a queda se repete em mais de um exercício', () => {
  const falling = days([[1, 70], [4, 70], [8, 80], [12, 80]]);
  assert.deepEqual(droppedExercises(falling, now), { names: ['supino', 'rosca'], seen: 2 });
  assert.equal(asksReason(falling, NO_LIGHT, now), 'treino');
  assert.equal(asksReason(falling, { week: null, quietUntil: '2026-12-25' }, now), null);
  assert.equal(asksReason(days([[1, 70], [4, 80], [8, 80]]), NO_LIGHT, now), null);
  assert.equal(asksReason(days([[1, 70], [4, 70]]), NO_LIGHT, now), null);
});

test('o motivo decide: doença e dor não viram semana leve, cabeça cheia mantém o treino', () => {
  assert.equal(decide(['doente', 'corpo'], 'semanas').kind, 'parar');
  assert.equal(decide(['dor'], 'semanas').kind, 'cuidar');
  assert.equal(decide(['corpo'], 'dias').kind, 'manter');
  assert.equal(decide(['sono', 'cabeca'], 'semanas').kind, 'leve');
  const mind = decide(['cabeca'], 'semanas');
  assert.equal(mind.kind, 'manter');
  assert.match(mind.tips.join(' '), /188/);
});

test('o relógio é um sinal a mais: sozinho, só depois de duas semanas, e nunca durante o silêncio', () => {
  const steady = days([[1, 80], [4, 80], [8, 80]]);
  const tired = (weeks: 1 | 2) => ({ low: 5, measured: 7, weeks });
  assert.equal(asksReason(steady, NO_LIGHT, now, tired(1)), null);
  assert.equal(asksReason(steady, NO_LIGHT, now, tired(2)), 'relogio');
  assert.equal(asksReason([], NO_LIGHT, now, tired(2)), null);
  assert.equal(asksReason(steady, { week: null, quietUntil: '2099-01-01' }, now, tired(2)), null);
});
