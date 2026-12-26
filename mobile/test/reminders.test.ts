import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { DAYS, type OrbeSnapshot } from '../src/domain/orbe-state.ts';
import { NO_REMINDERS, parseReminders, REMINDER_URLS, remindersFor, slotsOf } from '../src/domain/reminders.ts';

const meal = (title: string, time: string, items: unknown[] = [{}]) => ({ id: title, title, time, items });
const snapshot = { mealsByDay: Object.fromEntries(DAYS.map(({ id }) => [id, [meal('Almoço', '12:30'), meal('Ceia', id === 'dom' ? '22:00' : ''), meal('Vazia', '10:00', [])]])), measurements: [], consumedOn: {} } as unknown as OrbeSnapshot;

test('refeição igual todo dia vira um aviso só; a de um dia, um semanal', () => {
  const list = remindersFor({ ...NO_REMINDERS, meals: true }, snapshot);
  assert.deepEqual(list.map(({ title, hour, minute, weekday }) => [title, hour, minute, weekday]), [['Almoço', 12, 30, undefined], ['Ceia', 22, 0, 1]]);
});

test('sem conta ou tudo desligado, nenhum aviso; sem avaliação, nenhum de treino', () => {
  assert.deepEqual(remindersFor({ meals: true, water: true, training: '07:00', diary: '21:00', sunday: true }, null), []);
  assert.deepEqual(remindersFor(NO_REMINDERS, snapshot), []);
  assert.deepEqual(remindersFor({ ...NO_REMINDERS, training: '07:00' }, snapshot), []);
});

test('água e diário no horário, e todo aviso abre uma tela conhecida', () => {
  const list = remindersFor({ meals: true, water: true, training: '', diary: '21:00', sunday: false }, snapshot);
  assert.equal(list.length, 7);
  assert.equal(list.at(-1)!.hour, 21);
  assert.ok(list.every(({ url }) => REMINDER_URLS.includes(url)));
});

test('arquivo estranho desliga o que não se entende', () => {
  assert.deepEqual(parseReminders('{'), NO_REMINDERS);
  assert.deepEqual(parseReminders(null), NO_REMINDERS);
  assert.deepEqual(parseReminders('{"meals":true,"water":1,"training":"25:00","diary":"21:00"}'), { meals: true, water: false, training: '', diary: '21:00', sunday: false });
});

test('no navegador, cada aviso vira um minuto da semana, e o de domingo é às 18 h', () => {
  assert.deepEqual(slotsOf(remindersFor({ ...NO_REMINDERS, sunday: true }, snapshot)).map(({ at, url }) => [at, url]), [[1080, '/domingo']]);
  const meals = slotsOf(remindersFor({ ...NO_REMINDERS, meals: true }, snapshot));
  assert.deepEqual([meals.length, meals[0].at, meals[1].at, meals[7].at], [8, 750, 1320, 6 * 1440 + 750]);
});

test('o aviso vazio mostra o texto guardado mais recente, também na virada da semana', () => {
  const pick = new Function(`${readFileSync(new URL('../public/avisos.js', import.meta.url), 'utf8').split('self.addEventListener')[0]} return pick;`)() as (slots: { at: number }[], now: number) => { at: number }[];
  const slots = [{ at: 10078 }, { at: 750 }, { at: 748 }, { at: 780 }];
  assert.deepEqual(pick(slots, 752), [{ at: 750 }, { at: 748 }]);
  assert.deepEqual(pick(slots, 3), [{ at: 10078 }]);
  assert.deepEqual(pick(slots, 5000), []);
});
