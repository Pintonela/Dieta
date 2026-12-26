import assert from 'node:assert/strict';
import test from 'node:test';

import { createAssessment } from '../src/domain/assessment.ts';
import { energyFactor, GOALS, goalsOf } from '../src/domain/goals.ts';
import { BASE } from '../src/domain/nutri-base.ts';
import { checkCitations, dietSources, parseGathered, sourcesFor, topicsForQuestion } from '../src/domain/nutri-brain.ts';
import { parseMeasurement } from '../src/domain/orbe-state.ts';
import { planWeek } from '../src/domain/training-week.ts';
import { validateDietDraft } from '../src/domain/nutri-core.mjs';
// Só tipos vêm por "@/": o Node remove as linhas e o arquivo roda sem o Expo.
const { buildAiScript, buildGatherScript, describeNutriFailure } = await import('../src/data/cloud-brain.ts');

const measurement = (dietaryFocus: Record<string, string>) => parseMeasurement({ id: 'm-1', date: '2026-12-20', weight: 80, sex: 'male', age: 35, metrics: { height: 178 }, dietaryFocus });
const study = (id: string) => ({ id, title: `Study ${id}`, conclusion: 'Works.', level: 'forte', cautions: [] });
const gathered = (extra = {}) => parseGathered(JSON.stringify({
  evidence: [{ topic: 'proteina', studies: [study('1'), study('2')], discarded: { weaker: 4 } }, { topic: 'emagrecimento', studies: [study('1'), study('3')] }, { topic: 'inventado', studies: [] }],
  notes: [{ id: 'nota-1', title: 'Proteína no café', source: 'Aula', content: 'Prefiro 40 g de proteína no café.' }], library: null, failed: [], ...extra,
}));

test('os objetivos seguem a ordem, sem repetir, e o primeiro manda na faixa', () => {
  assert.deepEqual(goalsOf({ primary: 'hipertrofia', secondary: 'hipertrofia', tertiary: 'emagrecimento' }), ['hipertrofia', 'emagrecimento']);
  assert.deepEqual(goalsOf({ primary: 'voar', secondary: 'manutenção' }), ['manutenção']);
  assert.equal(energyFactor([]), null);
  const values = GOALS.map(({ value }) => value);
  for (const first of values) for (const second of values) for (const third of values) {
    const [min, max] = GOALS.find(({ value }) => value === first)!.range;
    const factor = energyFactor([first, second, third])!;
    assert.ok(factor > min && factor < max, `${first}, ${second}, ${third}: ${factor}`);
  }
  assert.ok(energyFactor(['recomposição corporal', 'hipertrofia'])! > energyFactor(['recomposição corporal', 'emagrecimento'])!);
  // O validador do site também entende o objetivo novo.
  const result = validateDietDraft({}, { assessment: { weight: 80, get: 2400, age: 35, height: 178, sex: 'masculino' }, focus: { primary: 'ganho de massa muscular' }, mealSlots: [], catalog: [] });
  assert.ok(!result.ok && !result.needsInformation);
});

test('a avaliação guarda a ordem e os dias, e deixa fora o que não foi dito', () => {
  const now = new Date(2026, 11, 23);
  const base = { date: '23/12/2026', method: 'navy', weight: '80' };
  const focus = createAssessment({ ...base, primary: 'recomposição corporal', secondary: 'hipertrofia', tertiary: 'ganho de massa muscular', trainingDays: 'seg,qui' }, now).record.dietaryFocus as Record<string, string>;
  assert.deepEqual([focus.primary, focus.secondary, focus.tertiary, focus.trainingDays], ['recomposição corporal', 'hipertrofia', 'ganho de massa muscular', 'seg,qui']);
  const empty = createAssessment(base, now).record.dietaryFocus as Record<string, string>;
  assert.ok(empty.primary === '' && !('tertiary' in empty) && !('trainingDays' in empty));
  assert.deepEqual(measurement({}).body, { height: 178, age: 35, sex: 'male' });
  assert.deepEqual(parseMeasurement({ id: 'x', date: '2026-01-01' }).body, { height: null, age: null, sex: null });
});

test('as fontes vêm na ordem certa e só quando tratam da pergunta', () => {
  assert.deepEqual(topicsForQuestion('quanta proteína para secar?', []), ['proteina', 'emagrecimento']);
  assert.deepEqual(topicsForQuestion('como descobrir minha proteína?', []), ['proteina']);
  assert.deepEqual(topicsForQuestion('o que é RIR?', []), ['forca']);
  assert.deepEqual(topicsForQuestion('e aí?', ['manutenção']), ['manutencao']);
  const sources = sourcesFor('quanta proteína por dia?', ['proteina'], gathered());
  assert.deepEqual(sources.map(({ kind }) => kind), ['caderno', 'base', 'base', 'estudo', 'estudo']);
  assert.ok(sources.filter(({ url }) => url).every(({ url }) => /^https:\/\/pubmed\.ncbi\.nlm\.nih\.gov\/\d+\/$/.test(url!)));
  assert.deepEqual(sourcesFor('qual a capital da França?', [], gathered()), []);
  // O mesmo estudo não aparece duas vezes na dieta; sem PubMed vale a base.
  assert.deepEqual(dietSources('proteína', ['proteina', 'emagrecimento'], gathered()).studies.map(({ url }) => url!.match(/\d+/)![0]), ['1', '3']);
  assert.equal(dietSources('proteína', ['proteina'], gathered({ evidence: [] })).studies[0].kind, 'base');
  assert.ok(BASE.every(({ pmid, content, source }) => /^\d{8}$/.test(pmid) && content && source));
  assert.equal(gathered().evidence[0].discarded, 4);
});

test('citação de fonte que não existe sai do texto', () => {
  const sources = sourcesFor('proteína', ['proteina'], gathered());
  assert.deepEqual(checkCitations('**Cerca** de 1,6 g [Fonte 2]. Outra [Fonte 99].', sources), { text: 'Cerca de 1,6 g [Fonte 2]. Outra.', invented: 1, used: [2] });
});

test('os pedidos ao servidor usam a sessão e não executam o texto da pessoa', async () => {
  const run = (script: string, cloud: (path: string, options: any) => Response) => new Promise<any>((resolve) => {
    new Function('fetch', 'window', script)(async (path: string, options: any) => cloud(path, options), { ReactNativeWebView: { postMessage: (text: string) => resolve(JSON.parse(text)) } });
  });
  const paths: string[] = [];
  const nasty = '"); alert(1); (" </script>';
  const partial = await run(buildGatherScript(['proteina', 'treino'], nasty), (path, options) => {
    paths.push(path);
    assert.equal(options.credentials, 'same-origin');
    return path.includes('evidence') ? new Response('', { status: 502 }) : Response.json(path.includes('notes') ? { notes: [] } : path.includes('search') ? { results: [] } : { documents: [] });
  });
  assert.deepEqual(parseGathered(partial.body), { evidence: [], notes: [], library: '{"documents":[],"results":[]}', failed: ['estudos'] });
  assert.ok(paths.includes(`/api/drive/search?q=${encodeURIComponent(nasty)}`) && !paths.some((path) => path.includes('evidence') && path.includes('alert')));
  assert.equal((await run(buildGatherScript([]), () => new Response('', { status: 401 }))).type, 'login');
  let sent = '';
  await run(buildAiScript(nasty), (_, options) => { sent = JSON.parse(options.body).prompt; return Response.json({ text: 'ok' }); });
  assert.equal(sent, nasty);
  assert.match(describeNutriFailure({ type: 'failed', status: 429 }), /limite/);
});

test('a semana respeita os dias escolhidos e treina cada músculo duas vezes quando dá', () => {
  const plan = (focus: Record<string, string>, items: any[] = []) => { const result = planWeek(measurement(focus), items); assert.ok('plan' in result); return result.plan; };
  const four = plan({ trainingDays: 'seg,ter,qui,sex', trainingLevel: 'intermediário' }, [
    { title: 'Supino', muscle: 'chest', done: { sessions: 9 } }, { title: 'Crucifixo', muscle: 'chest', done: { sessions: 2 } }, { title: 'Nunca feito', muscle: 'lats', done: null }]);
  assert.deepEqual(four.days.filter(({ session }) => session).map(({ day }) => day), ['seg', 'ter', 'qui', 'sex']);
  assert.deepEqual(four.days[0].session!.muscles.slice(0, 2).map(({ sets, exercise }) => [sets, exercise]), [[5, 'Supino'], [5, null]]);
  for (const trainingLevel of ['iniciante', 'intermediário', 'avançado']) for (const trainingDays of ['seg,qua,sex', 'seg,ter,qui,sex', 'seg,ter,qua,sex,sab', 'seg,ter,qua,qui,sex,sab']) {
    const longest = Math.max(...plan({ trainingDays, trainingLevel }).days.map(({ session }) => session?.muscles.reduce((sum, { sets }) => sum + sets, 0) ?? 0));
    assert.ok(longest <= 33, `${trainingLevel} ${trainingDays}: ${longest} séries num treino`);
  }
  for (const days of ['seg,qui', 'seg,qua,sex', 'seg,ter,qui,sex', 'seg,ter,qua,sex,sab', 'seg,ter,qua,qui,sex,sab']) {
    const times: Record<string, number> = {};
    for (const { session } of plan({ trainingDays: days }).days) for (const { id } of session?.muscles ?? []) times[id] = (times[id] ?? 0) + 1;
    assert.ok(Object.values(times).every((count) => count >= 2), days);
  }
  assert.equal(plan({ trainingDays: 'seg,ter,qua,qui,sex,sab,dom' }).days.filter(({ session }) => session).length, 6);
  assert.match(plan({ trainingDays: 'seg,qui' }).notes.join(' '), /não informou a experiência/);
  assert.match((planWeek(measurement({ trainingDays: 'seg' })) as { missing: string }).missing, /dois dias/);
  assert.equal(plan({ trainingFrequency: '3 a 4 dias por semana' }).guessedDays, true);
  for (const focus of [{}, { trainingFrequency: 'não treino atualmente' }, { trainingDays: 'seg', trainingType: 'cardio' }]) assert.ok('missing' in planWeek(measurement(focus as any)));
});

test('citação em lista perde só a fonte que não existe', () => {
  const sources = [{}, {}] as any[];
  const check = (text: string) => { const { text: clean, invented, used } = checkCitations(text, sources); return [clean, invented, used]; };
  assert.deepEqual(check('A [Fonte 1, 7].'), ['A [Fonte 1].', 1, [1]]);
  assert.deepEqual(check('A [Fontes 1 e 2].'), ['A [Fonte 1] [Fonte 2].', 0, [1, 2]]);
  assert.deepEqual(check('A [Fonte 1, Fonte 9].'), ['A [Fonte 1].', 1, [1]]);
  assert.deepEqual(check('A [fonte 9].'), ['A.', 1, []]);
});
