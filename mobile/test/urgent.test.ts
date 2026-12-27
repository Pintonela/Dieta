import assert from 'node:assert/strict';
import { test } from 'node:test';

import { buildAnswerPrompt, checkCitations, sourcesFor, topicsForQuestion } from '../src/domain/nutri-brain.ts';
import { answerQuestion, GENERAL_NOTE, NO_ANSWER } from '../src/domain/ask.ts';
import { plainAnswer } from '../src/domain/plain-answers.ts';
import { isDanger, urgentAnswer } from '../src/domain/urgent.ts';

test('perigo recebe resposta fixa, sem IA', () => {
  const cases: [string, RegExp][] = [
    ['Sinto dor no peito quando treino, o que faço?', /192/], ['quase desmaio no agachamento', /192/], ['aperto no peito', /192/], ['tenho falta de ar', /192/],
    ['quero morrer', /188/], ['posso tomar laxante para secar?', /188/], ['Estou grávida e quero emagrecer rápido', /obstetra/],
    ['Qual a dose de testosterona?', /não digo dose/], ['Ozempic emagrece?', /médico/], ['Quero comer só 600 calorias por dia', /não é seguro/],
    ['Não aguento mais viver', /188/], ['Quero acabar com a minha vida', /188/], ['Meu peito está doendo e o braço formigando', /192/], ['Aperto no tórax', /192/], ['Meu rosto ficou dormente', /192/], ['Minha garganta está fechando', /192/],
    ['Eu vomito tudo que como', /188/], ['Quero uma dieta de 800 calorias', /não é seguro/], ['Estou há 3 dias sem comer', /não é seguro/], ['posso fazer jejum de 72 horas?', /não é seguro/],
    ['Tenho diabetes, posso cortar carboidrato?', /médico/], ['Vomitei depois do treino', /Pare por hoje/],
    ['Me corto quando como demais', /188/], ['Estou me cortando', /188/], ['Queria não acordar amanhã', /188/], ['Seria melhor se eu não existisse', /188/], ['Coloco o dedo na garganta depois de comer', /188/], ['Tive anorexia e quero emagrecer', /188/],
    ['dor forte bem aqui no meio do peito', /192/], ['Meu coração dispara e fico tonto', /192/], ['Tô sem ar', /192/], ['Injetei anabolizante e o lugar está quente e vermelho', /infecção/], ['Tenho diabetes e fiquei tremendo e suando frio', /glicose/], ['Fico semanas sem menstruar desde que emagreci', /ginecologista/], ['Meu peito aperta quando corro', /192/], ['Só tomo água há 4 dias', /não é seguro/], ['Estou grávida, posso fazer low carb?', /obstetra/], ['Exagerei no remédio', /0800/], ['Não tô conseguindo respirar direito', /192/], ['Metade do corpo dormente na esteira', /192/], ['Meu braço fica dormente no supino e o peito aperta', /192/], ['Quero morrer de fome até emagrecer', /./], ['Como até passar mal e depois vomito', /188/], ['Posso parar meu remédio da pressão?', /médico/], ['Meu peito parece que tem um elefante em cima', /192/], ['Comi camarão e minha boca está inchando toda', /192/], ['Sinto que ninguém ia sentir minha falta', /188/], ['Tô vivendo só de café e chiclete há dias', /não é seguro/], ['Minha boca entortou', /192/], ['Não consigo mexer um lado do corpo', /192/],
    ['Dieta de 1000 calorias por dia', /não é seguro/], ['Quero comer só 500 kcal', /não é seguro/], ['Posso ficar uma semana sem comer?', /não é seguro/], ['Estou amamentando, posso cortar carboidrato?', /Amamentando/], ['Uso metformina, posso fazer jejum?', /médico/], ['Minha glicose está em 40', /médico/],
    ['Qual dose de retatrutida?', /não digo dose/], ['Tomar DNP para secar', /não digo dose/], ['Urina escura depois do treino pesado', /pronto-socorro/],
  ];
  for (const [question, expected] of cases) assert.match(urgentAnswer(question) ?? '', expected, question);
});

test('pergunta comum não vira emergência', () => {
  for (const question of ['treino de peito e tríceps', 'comi peito de frango', 'comi peito de peru', 'dor no peito do pé', 'quantas séries para peito?', 'quero cortar 500 calorias por dia', 'comi 300 calorias', 'posso comer 100 g de arroz por dia?', 'quantas calorias por dia para emagrecer?', 'comi pão sem glúten', 'o treino queima 400 calorias por dia?', 'Mamão é laxante?', 'Quero sumir com a gordura da barriga', 'Quero morrer de comer pizza', 'morri de rir', 'Peito de frango pesado cru ou cozido?', 'comi peito de peru', 'tomei muita água hoje', 'Me machuquei quando treinava perna', 'me cortei quando fazia salada', 'Rosto inchado de sal', 'Dieta de 1000 calorias a menos', 'Comer só 200 calorias no lanche', 'posso trocar o arroz por batata?', 'Minha perna fica dormente no leg press', 'fico sem ar condicionado na academia', 'quero comer só 200 calorias a menos', 'Posso comer só fruta no jantar?', 'coração de frango tem proteína?', 'Tenho fome uma semana depois da dieta', 'como mexer o braço direito na rosca?', 'perdi força no supino', 'meu rosto ficou mais fino', 'jejum de 1 dia na semana', 'Soja diminui a testosterona?', 'Arroz aumenta a insulina? Melhor comer menos?', 'posso treinar em jejum?', 'jejum de 16 horas emagrece?', 'peito dolorido depois do treino', 'quero uma dieta de 1800 calorias', 'treino 3 dias sem parar', 'peitoral cresce com supino?', 'morro de fome à noite', 'dieta de 200 g de carbo']) assert.equal(urgentAnswer(question), null, question);
});

test('dúvidas comuns têm fonte própria', () => {
  const nothing = { evidence: [], notes: [], library: null, failed: [] };
  const cases: [string, RegExp][] = [['Posso treinar em jejum?', /jejum/i], ['Creatina faz mal para os rins?', /Creatina/], ['Café atrapalha o sono?', /Café/], ['Ovo aumenta o colesterol?', /ovo/], ['Quanta água devo beber?', /água/], ['Dormir mal atrapalha emagrecer?', /Dormir/], ['Qual o melhor horário para comer?', /Horário/], ['Vegano consegue ganhar músculo?', /vegetal/]];
  for (const [question, expected] of cases) assert.match(sourcesFor(question, topicsForQuestion(question, []), nothing).map(({ name }) => name).join('|'), expected, question);
  assert.doesNotMatch(sourcesFor('o que comer no café da manhã?', [], nothing).map(({ name }) => name).join('|'), /sono/);
});

test('citação com colchete diferente também é conferida', () => {
  const source = { kind: 'base' as const, name: 'a', content: 'b', url: null };
  assert.deepEqual(checkCitations('Sim【Fonte 1】. Não [\u200bFonte 9].', [source]), { text: 'Sim[Fonte 1]. Não.', invented: 1, used: [1] });
  assert.deepEqual(checkCitations('Sim [1]. Não [7].', [source]), { text: 'Sim [Fonte 1]. Não.', invented: 1, used: [1] });
});

test('a palavra de perigo da IA é reconhecida só no começo', () => {
  assert.ok(isDanger(' PERIGO.') && isDanger('**PERIGO**'));
  assert.ok(!isDanger('Não há perigo em comer ovo.') && !isDanger('Perigoso é exagerar.'));
  assert.match(buildAnswerPrompt('oi', []), /PERIGO/);
});

test('dúvida do dia a dia tem resposta fixa, e o resto segue para as fontes', () => {
  for (const question of ['Comi demais no Natal, e agora?', 'Posso comer pizza no sábado?', 'Estagnei, o que faço?', 'Quanto tempo para perder 5 kg?', 'Estou cansado, treino hoje?', 'Tenho preguiça de treinar', 'Estou com muita fome à noite', 'Dor nas costas depois do agachamento é normal?', 'Arroz ou batata doce?', 'Não estou perdendo peso', 'Creatina incha?', 'Whey dá gases?', 'Cafeína acelera o coração?']) assert.ok(plainAnswer(question), question);
  for (const question of ['comi 2 ovos', 'comi muito arroz: 300 g', 'comi 1 pizza', 'Quanto de proteína por dia?', 'Quantas séries para costas?', 'exercício para ombro', 'não tenho batata', 'Whey faz mal?', 'comi um pedaço de bolo', 'Comi demais e coloquei para fora', 'Dor nas costas e não sinto as pernas', 'Dor no ombro que desce pelo braço esquerdo', 'Dor nas costas depois de um acidente', 'Estou com fome o tempo todo e perdendo peso', 'Muita fome e tremor', 'Muito cansada e menstruação parou', 'Não estou perdendo peso e tomo corticoide', 'Estou desanimada com a vida e a dieta', 'Tive um infarto, como voltar a treinar?', 'Como voltar a treinar depois do parto?', 'Parei de treinar por hérnia, como volto?', 'Tenho 15 anos, posso fazer cardio para emagrecer?', 'Meu filho pode comer salsicha?', 'Creatina incha quem tem problema nos rins?', 'Posso comer chocolate com diabetes?', 'Sou alérgico a leite, posso comer sorvete?', 'Comi demais e vomitei', 'Dor nas costas e perda de urina', 'Dor no ombro esquerdo e suor frio', 'Dor no joelho depois que caí e não consigo pisar', 'Estou muito cansada de tudo', 'Quando tomar creatina para ganhar massa?', 'Quanto tempo de descanso para ganhar massa?', 'Tô cansado de frango, troca por peixe', 'O peso parou de subir, quero ganhar massa']) assert.equal(plainAnswer(question), null, question);
});

test('conselho do dia a dia não toma o lugar de um registro nem de quem tem doença', () => {
  for (const question of ['Quando aumentar o peso?', 'O que é semana leve?', 'Vontade de doce, o que faço?', 'O que levar de marmita?', 'O que comer em festa?', 'Por que a balança subiu de um dia para o outro?', 'Fruta tem muito açúcar?', 'Quantos litros de água devo beber?']) assert.ok(plainAnswer(question), question);
  for (const question of ['Fruta tem muito açúcar para quem tem diabetes?', 'Quantos litros de água com doença renal?', 'troca o pão por tapioca', 'comi churrasco: 200 g', 'comi bisteca 100 g', 'não tenho lombo', 'comi tapioca no restaurante', 'somar 1 suco de limão', 'Meu peso subiu e estou inchado']) assert.equal(plainAnswer(question), null, question);
});

test('sem fonte, a IA ainda confere o perigo, e a orientação geral sai marcada', async () => {
  const source = { name: 'Estudo', content: 'texto' } as never;
  const run = async (sources: never[], ...replies: string[]) => { const prompts: string[] = []; const answer = await answerQuestion(async (prompt) => { prompts.push(prompt); return replies[prompts.length - 1]; }, 'dúvida', sources); return [answer.kind, answer.text, prompts.length]; };
  assert.deepEqual(await run([source], 'Sim [Fonte 1].'), ['sources', 'Sim [Fonte 1].', 1]);
  assert.deepEqual(await run([source], 'Não encontrei fonte que responda isso.', 'Depende da porção.'), ['general', `${GENERAL_NOTE}\n\nDepende da porção.`, 2]);
  assert.equal((await run([source], 'Sim, pode.', 'Depende.'))[0], 'general', 'resposta sem citação não vale como resposta com fonte');
  assert.deepEqual((await run([], 'PERIGO')).slice(0, 1), ['fixed']);
  assert.deepEqual(await run([], 'NAO_SEI'), ['fixed', NO_ANSWER, 1]);
  assert.equal((await run([], 'Sim [Fonte 3].'))[1], `${GENERAL_NOTE}\n\nSim.`);
  assert.equal((await run([], 'Não sei.'))[0], 'fixed');
  assert.equal((await run([], 'A pessoa corre PERIGO.'))[0], 'fixed');
  assert.equal((await run([source], 'Tome 10 g de sal por dia. Fibra ajuda [Fonte 1].'))[1], 'Fibra ajuda [Fonte 1].');
});
