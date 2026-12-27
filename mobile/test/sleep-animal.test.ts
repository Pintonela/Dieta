import assert from 'node:assert/strict';
import test from 'node:test';

import type { HealthDay, Night } from '../src/domain/health.ts';
import { ANIMALS, animalWeeks, sinceSix, sleepAnimal } from '../src/domain/sleep-animal.ts';
import { drawAnimal } from '../src/domain/sleep-animal-art.ts';

/** Noite que começa `from` horas depois das 18h da véspera e dura `hours`. */
const night = (index: number, from: number, hours: number, efficiency: number | null = 0.95): Night => {
  const start = new Date(2026, 0, index, 18).getTime() + from * 3_600_000;
  return { minutes: hours * 60, from: start, to: start + hours * 3_600_000, stages: [], awakeMinutes: 0, efficiency, heart: null, signals: { hrv: null, breath: null, oxygen: null, skin: null } };
};
const month = (make: (index: number) => Night | null): HealthDay[] => Array.from({ length: 30 }, (_, index) => ({ date: `2026-01-${String(index + 1).padStart(2, '0')}`, steps: null, activeKcal: null, night: make(index) }));
const animal = (make: (index: number) => Night | null, age: number | null = 35) => sleepAnimal(month(make), age).pattern?.animal.id ?? null;

test('cada padrão ganha o seu bicho', () => {
  assert.equal(animal((index) => night(index, 5, 6.7)), 'beija-flor', 'abaixo da referência, o bicho não diz que o sono basta');
  assert.equal(animal((index) => night(index, 5, 8)), 'urso');
  assert.equal(animal((index) => night(index, 3, 8)), 'galo');
  assert.equal(animal((index) => night(index, 8, 8)), 'coruja');
  assert.equal(animal((index) => night(index, index % 2 ? 4 : 7, 8)), 'macaco');
  assert.equal(animal((index) => night(index, 5, 8, 0.7)), 'gato');
  assert.equal(animal((index) => night(index, 5, 5)), 'beija-flor');
});

test('quem dorme de dia é coruja, e a virada da meia-noite não vira horário solto', () => {
  assert.equal(animal((index) => night(index, 14, 8)), 'coruja');
  assert.equal(sleepAnimal(month((index) => night(index, 14, 8)), 35).pattern!.animal.short, 'Dorme de dia');
  assert.equal(animal((index) => night(index, index % 2 ? 5.9 : 6.1, 8)), 'urso');
  const { pattern } = sleepAnimal(month((index) => night(index, index % 2 ? 5.9 : 6.1, 8)), 35);
  assert.deepEqual([pattern!.bed, pattern!.wake, pattern!.swing], ['23:59', '07:59', 6]);
});

test('sem 7 noites não há bicho, e sem fases a interrupção não é julgada', () => {
  const few = sleepAnimal(month((index) => (index >= 25 ? night(index, 5, 8) : null)), 35);
  assert.deepEqual([few.pattern, few.missing], [null, 2]);
  assert.equal(animal((index) => night(index, 5, 8, null)), 'urso');
  assert.equal(sleepAnimal([], null).missing, 7);
});

test('o histórico tem 4 semanas, da mais nova para a mais antiga', () => {
  const weeks = animalWeeks(month((index) => (index < 9 ? null : index >= 23 ? night(index, 5, 5) : night(index, 5, 8))), 35);
  assert.deepEqual(weeks.map(({ pattern }) => pattern?.animal.id ?? null), ['beija-flor', 'urso', 'urso', null]);
  assert.equal(weeks[0].to, '2026-01-30');
});

test('todo bicho tem desenho', () => {
  for (const { id } of ANIMALS) assert.match(drawAnimal(id), /^<svg[\s\S]*<\/svg>$/);
});

test('a explicação usa os números da pessoa e só o que foi medido', () => {
  const plain = sleepAnimal(month((index) => night(index, 5, 5)), 35);
  assert.match(plain.reasons.join(' '), /5 h 00 min por noite.*7 das 7 noites.*faltaram 14 h 00 min/);
  // Sem fases nem batimentos, não há frase sobre eles.
  assert.deepEqual(plain.findings.map(({ title }) => title), ['Da noite mais curta à mais longa', 'Fim de semana', 'Noites com 7 h ou mais']);
  const staged = sleepAnimal(month((index) => {
    const base = night(index, 5, 8);
    const cut = (from: number, to: number) => ({ from: base.from + from * 3_600_000, to: base.from + to * 3_600_000 });
    return { ...base, rest: 50, stages: [{ stage: 'deep', ...cut(0, 2) }, { stage: 'awake', ...cut(2, 2.5) }, { stage: 'light', ...cut(2.5, 6.5) }, { stage: 'rem', ...cut(6.5, 8) }] };
  }), 35).findings;
  const value = (name: string) => staged.find(({ title }) => title === name)?.value;
  assert.deepEqual([value('Vezes que acordou'), value('Sono profundo'), value('Sono REM'), value('Coração em repouso')], ['1 por noite', '27% do sono', '20% do sono', '50 bpm']);
});

test('fim de semana mais tarde aparece na explicação', () => {
  const { findings } = sleepAnimal(month((index) => night(index, [0, 6].includes(new Date(2026, 0, index + 1).getDay()) ? 7 : 5.5, 8)), 35);
  const found = findings.find(({ title }) => title === 'Fim de semana')!;
  assert.deepEqual([found.value, found.good], ['1 h 30 min mais tarde', false]);
});

test('numa viagem, vale a hora do lugar onde a pessoa dormiu', () => {
  const middle = Date.UTC(2026, 0, 10, 6, 0);
  assert.equal(sinceSix(middle, -180), 9 * 60);
  assert.equal(sinceSix(middle, 0), 12 * 60);
});
