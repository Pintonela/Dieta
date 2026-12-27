import assert from 'node:assert/strict';
import test from 'node:test';

import { asAccount, buildReadScript, buildSavedScript, buildSendScript, READ_STATE_SCRIPT, READ_WORKOUTS_SCRIPT, together, travelsAlone } from '../src/data/cloud-workouts.ts';
import { runTask } from '../src/domain/web-task.ts';

const run = (script: string, answer: (path: string, options: RequestInit) => Response | Promise<Response>) =>
  new Promise<{ type: string; body: string }>((done) => { runTask(script, 1000, async (path, options) => answer(path, options), (result) => done(result as { type: string; body: string })); });

test('as buscas da abertura vão juntas, e cada uma recebe a sua resposta', async () => {
  const seen: string[] = [];
  const scripts = [READ_STATE_SCRIPT, READ_WORKOUTS_SCRIPT, buildSavedScript({ items: [] }), buildReadScript('exercise?id=x')].map((script) => asAccount(script, 'conta-a'));
  const result = await run(together(scripts), async (path, options) => {
    seen.push(`${path} ${(options.headers as Record<string, string>)?.['X-Norbi-Account'] ?? '-'}`);
    if (path.startsWith('/api/training/workouts')) return Response.json({ workouts: [], next: null, sync: {} });
    if (path.startsWith('/api/training/exercise')) throw new Error('rede');
    return Response.json({ path });
  });
  const answers = (JSON.parse(result.body) as string[]).map((text) => JSON.parse(text) as { type: string; body?: string; error?: string });
  assert.deepEqual(answers.map(({ type }) => type), ['loaded', 'loaded', 'loaded', 'failed']);
  assert.match(answers[0].body!, /api\/state/);
  assert.match(answers[2].body!, /saved\/sync/);
  assert.equal(answers[3].error, 'network');
  assert.deepEqual(seen, ['/api/state -', '/api/training/workouts?limit=20 conta-a', '/api/training/saved/sync conta-a', '/api/training/exercise?id=x conta-a']);
});

test('sessão terminada volta para cada busca, e script quebrado não prende as outras', async () => {
  const result = await run(together([READ_STATE_SCRIPT, 'throw new Error()']), () => new Response(null, { status: 401 }));
  assert.deepEqual((JSON.parse(result.body) as string[]).map((text) => JSON.parse(text).type), ['login', 'failed']);
});

test('gravação viaja sozinha', () => {
  assert.equal(travelsAlone(buildSendScript('workout/save', {})), true);
  assert.equal(travelsAlone(READ_STATE_SCRIPT), false);
  assert.equal(travelsAlone(buildSavedScript({})), false);
});

test('uma busca travada não segura nem apaga as que já chegaram', async () => {
  const result = await run(together([READ_STATE_SCRIPT, READ_WORKOUTS_SCRIPT], 50), (path) => (path.startsWith('/api/state') ? Response.json({ path }) : new Promise<Response>(() => {})));
  const answers = (JSON.parse(result.body) as string[]).map((text) => JSON.parse(text) as { type: string; error?: string });
  assert.deepEqual(answers.map(({ type, error }) => error ?? type), ['loaded', 'timeout']);
});
