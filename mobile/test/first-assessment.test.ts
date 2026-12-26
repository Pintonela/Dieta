import assert from 'node:assert/strict';
import test from 'node:test';

import { CIRCUMFERENCES, createAssessment, previewAssessment } from '../src/domain/assessment.ts';
import { calculateBodyAssessment } from '../src/domain/body-assessment-engine.mjs';
import { ASKS, finalForm, isAnswered, TAPE_FIELDS, tapeGuide, tapeRange } from '../src/domain/first-assessment.ts';

const now = new Date(2026, 11, 24, 12);
const base = { date: '24/12/2026' };

test('primeira avaliação guiada grava só o que a pessoa respondeu', () => {
  const { record } = createAssessment(finalForm({ ...base, weight: '80', primary: 'emagrecimento' }), now);
  assert.deepEqual([record.date, record.weight, record.bf, record.waist, record.age], ['2026-12-24', 80, null, null, null]);
  assert.equal((record.dietaryFocus as Record<string, string>).primary, 'emagrecimento');
});

test('pular tudo não cria avaliação vazia', () => {
  assert.throws(() => createAssessment(finalForm(base), now), /ao menos uma medida/);
  assert.ok(ASKS.every((ask) => !isAnswered(ask, base)));
});

test('com a fita, estima a gordura e o gasto; sem ela, só o gasto', () => {
  const person = { ...base, weight: '80', height: '178', age: '35', sex: 'male', activityLevel: 'light' };
  const without = finalForm(person);
  assert.equal(without.method, '');
  assert.deepEqual([previewAssessment(without).result.bf, previewAssessment(without).energy.status], [null, 'calculated']);
  const tape = finalForm({ ...person, abdomen: '90', neck: '39' });
  assert.equal(tape.method, 'navy');
  assert.ok((previewAssessment(tape).result.bf ?? 0) > 5);
});

test('as medidas da fita existem no formulário completo', () => {
  const known = CIRCUMFERENCES.map(({ id }) => id);
  const asked = ASKS.find(({ id }) => id === 'tape')!.fields;
  assert.ok(Object.values(TAPE_FIELDS).flat().every((id) => known.includes(id) && asked.includes(id)));
});

test('a conta da fita bate com a equação original em centímetros, em vários corpos', () => {
  // As duas publicações da equação (polegadas e centímetros) diferem até 0,64 ponto entre si.
  const log = Math.log10;
  for (const height of [155, 165, 175, 190]) for (const neck of [32, 38, 42]) for (const middle of [75, 90, 110]) {
    const man = 495 / (1.0324 - 0.19077 * log(middle - neck) + 0.15456 * log(height)) - 450;
    const woman = 495 / (1.29579 - 0.35004 * log(middle + 100 - neck) + 0.221 * log(height)) - 450;
    const got = (input: object) => calculateBodyAssessment({ method: 'navy', height, neck, ...input } as never).bf!;
    if (man > 5) assert.ok(Math.abs(got({ sex: 'male', abdomen: middle }) - man) < 0.7);
    if (woman > 5) assert.ok(Math.abs(got({ sex: 'female', waist: middle, hip: 100 }) - woman) < 0.7);
  }
});

test('o resultado da fita vem com a faixa provável, e o guia muda com a categoria', () => {
  assert.deepEqual(tapeRange(20.1), [17, 24]);
  assert.deepEqual(tapeRange(3), [1, 7]);
  assert.match(tapeGuide('male').join(' '), /umbigo/);
  assert.match(tapeGuide('female').join(' '), /mais fina.*mais larga/);
  assert.deepEqual(tapeGuide(), []);
});
