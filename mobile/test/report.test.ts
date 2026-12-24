import assert from 'node:assert/strict';
import test from 'node:test';

import { parseCloudState } from '../src/domain/orbe-state.ts';
import { buildReport, REPORT_SECTIONS, type ReportOptions } from '../src/domain/report.ts';
import { parseTraining } from '../src/domain/workouts.ts';

const now = new Date(2026, 11, 23, 20);
const all: ReportOptions = { weeks: 4, sections: REPORT_SECTIONS.map(({ value }) => value) };
const read = (state: Record<string, unknown> = {}) => parseCloudState(JSON.stringify({ state: { mealsByDay: {}, ...state } }), now);
const workout = (id: string, date: Date, title: string, weightKg: number | null, reps = 8) => ({
  id, title: 'Treino', startTime: date.toISOString(), exercises: [{ title, sets: 3, setDetails: [{ type: 'normal', weightKg, reps }] }] });
const training = (workouts: unknown[], more = false) => parseTraining(JSON.stringify({ workouts, more }), now);
const evil = `<img src=x onerror="alert('1')">&`;

test('sem dados, tudo aparece como não informado, nunca zero', () => {
  const html = buildReport(read(), null, all, now);
  assert.match(html, /Nome: não informado/);
  assert.match(html, /Nenhuma avaliação registrada/);
  assert.match(html, /Dieta planejada: não informada/);
  assert.match(html, /Treinos: não informados/);
  assert.match(html, /Calorias por dia registradas<\/th><td>não informado/);
  assert.doesNotMatch(html, /\b0 (kg|cm|kcal|%|g)\b/);
  assert.doesNotMatch(html, /<svg|NaN|undefined|null/);
  assert.match(html, /Gerado em 23\/12\/2026 · Período: 26\/11\/2026 a 23\/12\/2026 \(4 semanas\)/);
});

test('todo texto dos dados é escapado e nada externo entra', () => {
  const snapshot = read({
    mealsByDay: { seg: [{ id: 'a', title: evil, time: evil, items: [{ name: evil, qty: evil, kcal: 100, p: 1, c: 1, g: 1 }] }] },
    measurements: [{ id: 'm', date: '2026-12-20', methodLabel: evil, weight: 80, dietaryFocus: { foodRestrictions: evil, foodPreferences: evil, mealCount: evil, trainingLevel: evil, trainingType: evil, trainingFrequency: evil, primary: evil } }],
  });
  const html = buildReport(snapshot, training([workout('a', new Date(2026, 11, 22), evil, 80)]), { ...all, name: `</p><script>x</script>` }, now);
  assert.doesNotMatch(html, /<img|<script|onerror="|<link|<iframe|url\(|https?:\/\//);
  assert.match(html, /&#60;img src=x onerror=&#34;alert\(&#39;1&#39;\)&#34;&#62;&#38;/);
  assert.match(html, /Nome: &#60;\/p&#62;&#60;script&#62;/);
});

test('a avaliação fictícia não conta e a ausente não é completada com outra', () => {
  const snapshot = read({ measurements: [{ id: 'novo', date: '2026-12-20', weight: 80 }, { id: 'velho', date: '2026-12-01', weight: 82, bf: 25, waist: 90 }] });
  // Dados antigos do aparelho poderiam trazer a fictícia.
  snapshot.measurements.unshift({ id: 'm-init', date: '2026-12-22', weight: 33.3, bodyFat: null, waist: null });
  const html = buildReport(snapshot, null, all, now);
  assert.doesNotMatch(html, /33,3|22\/12\/2026/);
  assert.match(html, /Gordura corporal<\/th><td>não informado/);
  assert.match(html, /−2,0 kg \(de 82,0 kg em 01\/12\/2026 para 80,0 kg em 20\/12\/2026\)/);
  assert.match(html, /só uma medida no período/);
  assert.equal(html.match(/<svg/g)!.length, 1);
});

test('avaliações fora do período ficam fora da evolução', () => {
  const html = buildReport(read({ measurements: [{ id: 'a', date: '2026-10-01', weight: 90 }] }), null, all, now);
  assert.match(html, /anterior ao período/);
  assert.match(html, /Nenhuma avaliação neste período/);
});

test('a dieta traz a média do plano e o consumo só dos últimos 7 dias', () => {
  const meal = (kcal: number) => [{ id: 'a', title: 'Café', items: [{ name: 'Pão', qty: '1', kcal, p: 10, c: 20, g: 5 }] }];
  const html = buildReport(read({ mealsByDay: { seg: meal(2000), ter: meal(3000), qua: [] }, checks: { 'ter:a:0': true }, checkDates: { 'ter:a:0': '2026-12-22' } }), null, all, now);
  assert.match(html, /Média de 2 dias com dieta<\/strong><\/td><td>1,0<\/td><td>2\.500<\/td>/);
  assert.match(html, /1 de 7/);
  assert.match(html, /3\.000 kcal \(plano desses dias: 3\.000 kcal\)/);
  assert.match(html, /não informa a adesão à dieta antes desses 7 dias/);
});

test('os treinos trazem a primeira e a última carga do período', () => {
  const list = [
    workout('a', new Date(2026, 11, 22, 18), 'Supino', 90, 5),
    workout('b', new Date(2026, 11, 10, 18), 'Supino', 85),
    workout('c', new Date(2026, 11, 1, 18), 'Supino', 80),
    workout('d', new Date(2026, 9, 1, 18), 'Supino', 200),
  ];
  const html = buildReport(read(), training(list, true), all, now);
  assert.match(html, /<td>Supino<\/td><td>80 kg × 8 \(01\/12\/2026\)<\/td><td>90 kg × 5 \(22\/12\/2026\)<\/td><td>3<\/td>/);
  assert.match(html, /Séries registradas<\/th><td>9</);
  assert.doesNotMatch(html, /200 kg|não cobre/);
});

test('avisa quando o histórico de treinos não cobre o período', () => {
  const list = [workout('a', new Date(2026, 11, 22, 18), 'Supino', 90)];
  assert.match(buildReport(read(), training(list, true), all, now), /não cobre todo o período/);
  assert.doesNotMatch(buildReport(read(), training(list), all, now), /não cobre/);
});

test('só entram as partes escolhidas; origem e limites sempre', () => {
  const html = buildReport(read(), null, { weeks: 12, sections: ['goals'] }, now);
  assert.match(html, /<h2>Objetivos/);
  assert.match(html, /<h2>Origem dos dados e limites/);
  assert.doesNotMatch(html, /<h2>(Última|Evolução|Dieta|Treinos)/);
  assert.match(html, /\(12 semanas\)/);
});

test('avisa que os treinos param na última leitura do servidor', () => {
  const stale = { ...training([workout('a', new Date(2026, 11, 8, 18), 'Supino', 80)]), sync: { done: true, stored: 1, expected: 1, syncedAt: new Date(2026, 11, 9, 20).toISOString(), paused: true } };
  assert.match(buildReport(read(), stale, all, now), /Treinos lidos em 09\/12\/2026/);
});
