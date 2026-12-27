/**
 * Teste do app no navegador: sobe uma nuvem simulada (Worker real, banco em memória, Hevy inventado) e abre o Expo web.
 * Só escuta neste computador e nunca acessa a nuvem de verdade. Tudo volta ao começo quando o comando é reiniciado.
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';

import worker from '../../hevy-worker/src/index.js';
import { createTrainingDatabase } from '../../hevy-worker/test-support/d1-sqlite.js';

const [CLOUD_PORT, WEB_PORT] = [8787, 8090];
const DAY_MS = 24 * 60 * 60 * 1000;
const ago = (days, hour = 18) => { const date = new Date(Date.now() - days * DAY_MS); date.setHours(hour, 15, 0, 0); return date; };
const dateOf = (days) => ago(days, 12).toISOString().slice(0, 10);

const food = (name, key, grams, qty, kcal, p, c, g, f = 0) => ({ name, key, grams, qty, kcal, p, c, g, f, cl: c - f });
const meals = (extra) => [
  { id: 'cafe', title: 'Café da manhã', time: '07:30', items: [
    food('Aveia em flocos', 'aveia', 45 + extra, `${45 + extra} g`, 3.94 * (45 + extra), 0.139 * (45 + extra), 0.666 * (45 + extra), 0.085 * (45 + extra), 0.091 * (45 + extra)),
    food('Ovo inteiro', 'ovo', 120, '2 ovos', 175, 16, 0.7, 11.4),
    food('Morango', 'morango', 90, '90 g', 27, 0.8, 6.1, 0.3, 1.5) ] },
  { id: 'almoco', title: 'Almoço', time: '12:30', items: [
    food('Peito de frango grelhado', 'frango', 150, '150 g', 238.5, 48, 0, 3.75),
    food('Arroz branco cozido', 'arroz', 150, '150 g', 192, 3.8, 42.2, 0.3, 2.4),
    food('Feijão carioca cozido', 'feijao', 100, '100 g', 76, 4.8, 13.6, 0.5, 8.5) ] },
  { id: 'jantar', title: 'Jantar', time: '20:00', items: [food('Peito de frango grelhado', 'frango', 120, '120 g', 190.8, 38.4, 0, 3), food('Legumes cozidos', 'legumes', 150, '150 g', 41, 2.2, 8.3, 0.5, 4.5)] },
];
const yesterday = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'][ago(1).getDay()];
const row = { version: 1, state_json: JSON.stringify({
  mealsByDay: Object.fromEntries(['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom'].map((day, index) => [day, meals(index * 5)])),
  // Ontem, só a aveia e os ovos do café: mostra o botão “Comi o mesmo de ontem”.
  checks: Object.fromEntries([0, 1].map((index) => [yesterday + ':cafe:' + index, true])), checkDates: Object.fromEntries([0, 1].map((index) => [yesterday + ':cafe:' + index, dateOf(1)])), water: {},
  // Quatro semanas inventadas de peso e comida, para ver a tendência e o gasto real. Um dia em cada sete fica incompleto.
  diary: Object.fromEntries(Array.from({ length: 27 }, (_, index) => index + 1).map((ago) => [dateOf(ago), {
    ...(ago % 3 ? { weight: Math.round((79 + ago * 0.06 + 0.5 * Math.sin(ago * 2.4)) * 10) / 10 } : {}),
    total: { kcal: 2100 + (ago % 4) * 60, p: 150, c: 220, g: 65, n: ago % 7 ? 12 : 5, of: 12 },
  }])), waterDates: {}, macroDietBaseByDay: {}, photos: [], exams: [{ id: 'exame-teste', fileName: 'Exame inventado.pdf', uploadedAt: dateOf(20) + 'T12:00:00Z', pageCount: 1, text: 'inventado', results: [
    { category: 'Hemograma', label: 'Hemoglobina', value: '14,2', unit: 'g/dL', details: '13,0 a 17,0' }, { category: 'Vitaminas e minerais', label: 'Ferritina', value: '95', unit: 'ng/mL', details: '30 a 400' }, { category: 'Vitaminas e minerais', label: 'Vitamina B12', value: '', unit: '', details: 'Resultado não reconhecido; confira o texto original.' } ] }],
  measurements: [[13, 79.4, 17.2, 85], [48, 80.1, null, 86.5], [95, 81.6, 18.9, 88]].map(([days, weight, bf, waist], index) => ({ id: `teste-${index}`, date: dateOf(days), weight, bf, waist,
    sex: 'male', age: 35, metrics: { height: 178 }, energy: { status: 'calculated', tmb: 1700, get: 2400 },
    dietaryFocus: { primary: 'recomposição corporal', secondary: 'hipertrofia', tertiary: 'ganho de massa muscular', trainingDays: 'seg,ter,qui,sex', trainingLevel: 'intermediário', trainingType: 'musculação', mealCount: '4' } })),
}) };

// SQLite em memória, com as migrações de verdade. A conta do dono começa com os dados inventados; as outras, vazias.
const DB = await createTrainingDatabase({ agreed: false });
if (!DB) throw new Error('Este teste precisa do Node 24.');
DB.sqlite.exec('CREATE TABLE app_state (owner_id TEXT PRIMARY KEY, state_json TEXT NOT NULL, version INTEGER NOT NULL, updated_at TEXT)');
DB.sqlite.prepare('INSERT INTO app_state VALUES (?, ?, ?, CURRENT_TIMESTAMP)').run(createHash('sha256').update('teste@example.com').digest('hex'), row.state_json, row.version);
// Chave de avisos inventada a cada vez que a nuvem de teste sobe.
const pushKey = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const env = { ALLOWED_ORIGIN: 'https://pintonela.github.io', ALLOWED_EMAIL: 'teste@example.com', ALLOWED_TESTERS: 'nova@example.com', HEVY_API_KEY: 'teste', VAPID_PRIVATE_KEY: JSON.stringify(await crypto.subtle.exportKey('jwk', pushKey.privateKey)), DB };
// IA inventada: responde com um texto fixo que cita a primeira fonte e, no pedido de dieta, falha de propósito para mostrar o caminho das regras.
/** Semana inventada: em cada vaga, o último exercício livre do músculo pedido. */
const fakeWeek = (prompt) => {
  const list = [...prompt.matchAll(/^(E\d+) \| ([^|]+) \| /gm)].map(([, code, muscle]) => ({ code, muscle }));
  const treinos = [...prompt.matchAll(/^Treino \d+: [^|\n]+ \| (.+)$/gm)].map(([, slots]) => {
    const used = new Set();
    return slots.split(' | ').map((slot) => {
      const found = list.findLast(({ code, muscle }) => muscle === slot.replace(/ \(\d+ séries\)$/, '') && !used.has(code));
      used.add(found?.code);
      return found?.code;
    });
  });
  return JSON.stringify({ treinos, motivo: 'Resposta inventada para teste: séries divididas em dois dias [Fonte 1].' });
};
/** Treino inventado, só com códigos que o app ofereceu: os primeiros de cada parte. */
const fakeWorkout = (prompt) => {
  const taken = {};
  const exercicios = [...prompt.matchAll(/^(E\d+) \| (\w+)(.*)$/gm)].flatMap(([, id, kind, rest]) => {
    // Um por músculo; nas outras partes, dois.
    const group = kind === 'musculacao' ? rest.split('|')[1] : kind;
    taken[group] = (taken[group] ?? 0) + 1;
    if (taken[group] > (kind === 'musculacao' ? 1 : 2)) return [];
    const timed = rest.includes('por tempo') || kind === 'mobilidade' || kind === 'alongamento';
    return { id, series: kind === 'musculacao' ? 3 : 1, min: timed ? 30 : 8, max: timed ? 40 : 12, descanso: 90 };
  });
  return JSON.stringify({ exercicios, motivo: 'Resposta inventada para teste: séries divididas entre os músculos [Fonte 1]. Esta citação não existe [Fonte 99].' });
};
/** Prato inventado: dois alimentos da tabela e um que não está nela. */
const fakePlate = JSON.stringify({ alimentos: [{ nome: 'Arroz branco cozido', gramas: 150, kcal100: 130 }, { nome: 'Peito de frango grelhado', gramas: 120, kcal100: 165 }, { nome: 'Farofa inventada', gramas: 30, kcal100: 400 }] });
const fakeDiet = JSON.stringify({ alimentos: [['Café da manhã', 'Pão francês', 50, true, 300], ['Café da manhã', 'Café com leite', 200, false, 45], ['Almoço', 'Arroz cozido', 200, true, 130], ['Almoço', 'Feijão cozido', 100, true, 76], ['Almoço', 'Lasanha inventada', 250, false, 160], ['Jantar', 'Macarrão cozido', 250, true, 150]].map(([refeicao, nome, gramas, escrito, kcal100]) => ({ refeicao, nome, gramas, escrito, kcal100 })) });
env.AI = { run: async (_, { messages }) => ({ choices: [{ message: { content: Array.isArray(messages[1].content) ? (messages[1].content[0].text.includes('dieta') ? fakeDiet : fakePlate) : messages[1].content.startsWith('Você organiza o método') ? JSON.stringify({ ideias: [{ assunto: 'treino', titulo: 'Ideia inventada para teste', ideia: 'Faça duas séries bem feitas por exercício e anote a carga em todo treino.', estudo: 1, relacao: 'parte' }, { assunto: 'forca', titulo: 'Segunda ideia de teste', ideia: 'Descanse três minutos nos exercícios grandes antes da próxima série.', estudo: null, relacao: 'sem' }, { assunto: 'treino', titulo: 'Deve sair', ideia: 'Use testosterona para render mais no treino.', estudo: null, relacao: 'sem' }] }) : messages[1].content.startsWith('Você classifica') ? JSON.stringify({ areas: /escadas/.test(messages[1].content) ? ['joelho'] : [], sinais: [] }) : messages[1].content.startsWith('Você escolhe os exercícios de UMA semana') ? fakeWeek(messages[1].content) : messages[1].content.startsWith('Você monta UM treino') ? fakeWorkout(messages[1].content) : messages[1].content.startsWith('TAREFA') ? 'sem dieta' : 'Resposta inventada para teste: comece por cerca de 1,6 g por kg [Fonte 1]. Esta citação não existe [Fonte 99].' } }] }) };
/** Conta em uso. Abrir http://localhost:8787/trocar-conta alterna entre a do dono e uma nova, vazia; `?sem-acesso` usa um e-mail fora da lista. */
let email = 'teste@example.com';
const ctx = { access: { getIdentity: async () => ({ email }) } };

const set = (type, weight_kg, reps, rpe = null) => ({ type, weight_kg, reps, rpe });
const TITLES = ['PUSH', 'PULL', 'LEGS', 'PUSH 2'];
const kg = (index) => 40 + Math.round((90 - index) / 5) * 2.5;
const workouts = Array.from({ length: 90 }, (_, index) => ({
  id: `treino-${index}`, title: TITLES[index % TITLES.length], updated_at: ago(1 + index * 2).toISOString(), start_time: ago(1 + index * 2).toISOString(), end_time: new Date(ago(1 + index * 2).getTime() + 3_600_000).toISOString(),
  exercises: [
    { title: 'Bench Press (Barbell)', exercise_template_id: 'SUPINO', sets: [set('warmup', 20, 15), set('normal', kg(index), 10), set('normal', kg(index), 8, 8.5), set('failure', kg(index), 6, 10)] },
    { title: 'Pull Up', exercise_template_id: 'BARRA', sets: [set('normal', null, 12), set('normal', null, 1)] },
    // Chegou ao topo da meta em todas as séries: o app sugere subir a carga.
    { title: 'Lat Pulldown (Cable)', exercise_template_id: 'LATS0', sets: [set('normal', 40, 9), set('normal', 40, 9, 8)] },
    { title: 'Plank', exercise_template_id: 'PRANCHA', sets: [{ type: 'normal', duration_seconds: 45 }, { type: 'normal', duration_seconds: 90 }] },
    { title: 'Treadmill', sets: [{ type: 'normal', distance_meters: 5250, duration_seconds: 1830 }] },
    { title: 'Stretching', sets: [{ type: 'normal' }] },
  ],
}));
const template = (id, title, muscle, equipment, type = 'weight_reps', others = []) =>
  ({ id, title, type, primary_muscle_group: muscle, secondary_muscle_groups: others, equipment, is_custom: false, thumbnail_url: null });
/** Nomes comuns, em inglês como o Hevy manda. A lista de verdade vem da conta da pessoa. */
const NAMES = {
  chest: 'Incline Bench Press (Barbell)|Incline Bench Press (Dumbbell)|Bench Press (Dumbbell)|Decline Bench Press (Barbell)|Chest Press (Machine)|Butterfly (Pec Deck)|Cable Fly Crossovers|Chest Fly (Dumbbell)|Push Up|Chest Dip',
  lats: 'Lat Pulldown (Cable)|Lat Pulldown - Close Grip (Cable)|Seated Cable Row - V Grip (Cable)|Bent Over Row (Barbell)|Dumbbell Row|T Bar Row|Straight Arm Lat Pulldown (Cable)|Chin Up|Pull Up (Assisted)|Pull Up (Weighted)',
  quadriceps: 'Squat (Barbell)|Front Squat|Hack Squat (Machine)|Leg Press (Machine)|Leg Extension (Machine)|Bulgarian Split Squat|Lunge (Dumbbell)|Goblet Squat|Step Up|Sissy Squat (Weighted)',
  shoulders: 'Overhead Press (Barbell)|Shoulder Press (Dumbbell)|Shoulder Press (Machine)|Lateral Raise (Dumbbell)|Lateral Raise (Cable)|Lateral Raise (Machine)|Front Raise (Dumbbell)|Rear Delt Reverse Fly (Machine)|Face Pull|Arnold Press (Dumbbell)',
  biceps: 'Bicep Curl (Barbell)|Bicep Curl (Dumbbell)|Bicep Curl (Cable)|Hammer Curl (Dumbbell)|Preacher Curl (Barbell)|Preacher Curl (Machine)|Concentration Curl|EZ Bar Biceps Curl|Incline Curl (Dumbbell)|Spider Curl (Dumbbell)',
  triceps: 'Triceps Pushdown|Triceps Rope Pushdown|Skullcrusher (Barbell)|Triceps Extension (Dumbbell)|Triceps Extension (Cable)|Triceps Dip|Triceps Kickback (Dumbbell)|Bench Press - Close Grip (Barbell)',
  hamstrings: 'Romanian Deadlift (Barbell)|Romanian Deadlift (Dumbbell)|Lying Leg Curl (Machine)|Seated Leg Curl (Machine)|Good Morning (Barbell)|Deadlift (Barbell)',
  glutes: 'Hip Thrust (Barbell)|Hip Thrust (Machine)|Glute Bridge|Cable Pull Through|Glute Kickback (Machine)|Sumo Deadlift',
  calves: 'Standing Calf Raise (Machine)|Seated Calf Raise|Calf Press (Machine)',
  abdominals: 'Crunch|Cable Crunch|Hanging Leg Raise|Russian Twist (Weighted)|Leg Raise Parallel Bars',
};
const gearOf = (name) => (/Barbell|Bar /.test(name) ? 'barbell' : /Dumbbell/.test(name) ? 'dumbbell' : /Machine|Cable|Pec Deck|Pushdown|Face Pull/.test(name) ? 'machine' : 'none');
const templates = [
  template('SUPINO', 'Bench Press (Barbell)', 'chest', 'barbell', 'weight_reps', ['triceps', 'shoulders']), template('BARRA', 'Pull Up', 'lats', 'none', 'bodyweight_reps', ['biceps']),
  template('PRANCHA', 'Plank', 'abdominals', 'none', 'duration'), { ...template('CUSTOM', 'My Backyard Row', 'upper_back', 'dumbbell'), is_custom: true },
  ...Object.entries(NAMES).flatMap(([muscle, names]) => names.split('|').map((name, index) => template(`${muscle.toUpperCase()}${index}`, name, muscle, gearOf(name)))),
];
const events = [];
const target = (weight_kg, start, end) => ({ type: 'normal', weight_kg, reps: null, rep_range: { start, end }, distance_meters: null, duration_seconds: null, custom_metric: null });
const routines = [
  { id: 'rotina-a', title: 'PUSH', folder_id: null, updated_at: ago(20).toISOString(), created_at: ago(40).toISOString(), exercises: [
    { index: 0, title: 'Bench Press (Barbell)', exercise_template_id: 'SUPINO', superset_id: null, rest_seconds: 90, pinned_notes: [], sets: [{ ...target(20, null, null), type: 'warmup', reps: 15, rep_range: null }, target(60, 8, 12), target(60, 8, 12)] },
    { index: 1, title: 'Lat Pulldown (Cable)', exercise_template_id: 'LATS0', superset_id: null, rest_seconds: 90, pinned_notes: [], sets: [target(40, 5, 9), target(40, 5, 9)] },
    { index: 2, title: 'Plank', exercise_template_id: 'PRANCHA', superset_id: null, rest_seconds: null, pinned_notes: [], sets: [{ type: 'normal', duration_seconds: 60 }] }] },
  // Campo que o PUT não aceita: serve para ver o aviso de perda.
  { id: 'rotina-b', title: 'PULL', folder_id: 3, updated_at: ago(10).toISOString(), created_at: ago(40).toISOString(), exercises: [
    { index: 0, title: 'Pull Up', exercise_template_id: 'BARRA', superset_id: null, rest_seconds: 120, pinned_notes: [{ id: 'n1', content: 'Sem balanço' }], campo_inventado: 'x', sets: [target(null, 6, 10)] }] },
];

const article = (id, title, type, year) => `<PubmedArticle><PMID Version="1">${id}</PMID><PubDate><Year>${year}</Year></PubDate><ISOAbbreviation>Rev Teste</ISOAbbreviation><ArticleTitle>${title}</ArticleTitle><AbstractText Label="CONCLUSIONS">Invented conclusion for tests.</AbstractText><Author ValidYN="Y"><LastName>Phillips</LastName><Initials>SM</Initials></Author><PublicationType UI="D">${type}</PublicationType></PubmedArticle>`;

/** Hevy e PubMed inventados: nada sai deste computador. */
globalThis.fetch = async (input, { method = 'GET', body } = {}) => {
  const { hostname, pathname, searchParams } = new URL(String(input));
  if (hostname === 'eutils.ncbi.nlm.nih.gov') return pathname.endsWith('esearch.fcgi') ? Response.json({ esearchresult: { idlist: ['1', '2', '3'] } })
    : new Response(article(1, 'Invented meta-analysis of protein', 'Meta-Analysis', 2024) + article(2, 'Invented trial', 'Randomized Controlled Trial', 2023) + article(3, 'Invented opinion', 'Editorial', 2024));
  const [page, size] = [Number(searchParams.get('page')), Number(searchParams.get('pageSize'))];
  const list = (name, items) => Response.json({ page, page_count: Math.max(1, Math.ceil(items.length / size)), [name]: items.slice((page - 1) * size, page * size) });
  if (method === 'POST' && pathname === '/v1/exercise_templates') {
    const { exercise } = JSON.parse(body);
    templates.push({ ...template(`NOVO${templates.length}`, exercise.title, exercise.muscle_group, exercise.equipment_category, exercise.exercise_type, exercise.other_muscles), is_custom: true });
    return Response.json({ id: templates.length });
  }
  if (method === 'POST' && pathname === '/v1/workouts') {
    const { workout } = JSON.parse(body);
    const saved = { ...workout, id: `feito-${workouts.length}`, updated_at: new Date().toISOString(), exercises: workout.exercises.map((exercise) => ({ ...exercise, title: templates.find(({ id }) => id === exercise.exercise_template_id)?.title ?? 'Desconhecido' })) };
    workouts.unshift(saved);
    events.unshift({ type: 'updated', workout: saved });
    return Response.json({ workout: [saved] }, { status: 201 });
  }
  const routine = routines.find(({ id }) => pathname === `/v1/routines/${id}`);
  if (method === 'PUT' && routine) {
    const sent = JSON.parse(body).routine;
    const exercises = sent.exercises.map((exercise, index) => ({ ...exercise, index, title: templates.find(({ id }) => id === exercise.exercise_template_id)?.title ?? 'Desconhecido' }));
    Object.assign(routine, sent, { exercises, updated_at: new Date().toISOString() });
    return Response.json({ routine });
  }
  if (method !== 'GET') return new Response('', { status: 404 });
  if (routine) return Response.json({ routine });
  if (pathname === '/v1/workouts') return list('workouts', workouts);
  if (pathname === '/v1/workouts/count') return Response.json({ workout_count: workouts.length });
  if (pathname === '/v1/workouts/events') return list('events', events);
  if (pathname === '/v1/routines') return list('routines', routines);
  if (pathname === '/v1/exercise_templates') return list('exercise_templates', templates);
  return new Response('', { status: 404 });
};

// Um PDF inventado na biblioteca, importado pela mesma rota que o site usa.
await worker.fetch(new Request('https://orbe.example.workers.dev/api/drive/index', { method: 'POST', headers: { Origin: env.ALLOWED_ORIGIN, 'Content-Type': 'application/json' }, body: JSON.stringify({
  document: { id: 'pdf-teste-0001', name: 'Guia de teste.pdf', mimeType: 'application/pdf', size: 1000 }, reset: true, startIndex: 0, expectedChunks: 1, chunks: ['[Página 3] Texto inventado: a proteína ajuda na recuperação muscular.'] }) }), env, ctx);

createServer(async (request, response) => {
  const cors = { 'Access-Control-Allow-Origin': `http://localhost:${WEB_PORT}`, 'Access-Control-Allow-Credentials': 'true', 'Access-Control-Allow-Headers': 'Content-Type, X-Norbi-Account', 'Access-Control-Allow-Methods': 'GET, PUT, POST' };
  if (request.method === 'OPTIONS') return response.writeHead(204, cors).end();
  if (request.url === '/trocar-conta?sem-acesso') {
    email = 'fora@example.com';
    return response.writeHead(200, cors).end(email);
  }
  if (request.url === '/trocar-conta') {
    email = email.startsWith('teste') ? 'nova@example.com' : 'teste@example.com';
    return response.writeHead(200, cors).end(email);
  }
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const origin = 'https://orbe.example.workers.dev';
  const headers = new Headers({ 'Content-Type': request.headers['content-type'] ?? 'application/json' });
  if (request.method !== 'GET') headers.set('Origin', origin);
  headers.set('Sec-Fetch-Site', 'same-origin');
  if (request.headers['x-norbi-account']) headers.set('X-Norbi-Account', request.headers['x-norbi-account']);
  const result = await worker.fetch(new Request(origin + request.url, { method: request.method, headers, body: chunks.length ? Buffer.concat(chunks) : undefined }), env, ctx);
  response.writeHead(result.status, { ...cors, 'Content-Type': 'application/json' }).end(await result.text());
}).listen(CLOUD_PORT, '127.0.0.1');

const expo = spawn('npx', ['expo', 'start', '--web', '--port', String(WEB_PORT)], { cwd: new URL('..', import.meta.url), stdio: 'inherit', shell: true });
expo.on('exit', (code) => process.exit(code ?? 0));
