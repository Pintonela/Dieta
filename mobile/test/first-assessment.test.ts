import assert from 'node:assert/strict';
import test from 'node:test';

import { CIRCUMFERENCES, createAssessment, previewAssessment } from '../src/domain/assessment.ts';
import { ASKS, finalForm, isAnswered, TAPE_FIELDS } from '../src/domain/first-assessment.ts';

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
