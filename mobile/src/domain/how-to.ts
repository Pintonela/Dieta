/** Como usar o Norbi. Função nova entra aqui: as boas-vindas e o guia leem o mesmo texto. */
export type Version = 'iphone' | 'navegador' | 'android';
export type Tip = { label: string; text: string };

/** O iPad se apresenta como Mac; o que o entrega é a tela de toque. */
export function versionOf(os: string, agent = '', touchPoints = 0): Version {
  if (os === 'android') return 'android';
  return os === 'ios' || /iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && touchPoints > 1) ? 'iphone' : 'navegador';
}

export const DAILY: Tip[] = [
  { label: '1. Conte como você está', text: 'Peso, medidas e objetivo. Sem fita métrica? Só o peso já ajuda.' },
  { label: '2. Monte a dieta e o treino', text: 'Você responde, eu monto, e você muda o que quiser.' },
  { label: '3. Marque o que comeu', text: 'Em Hoje, um toque por alimento. Comeu outra coisa? Some em “Comi algo”.' },
  { label: '4. Anote o treino', text: 'Abra o treino e anote carga e repetições. Eu marco o descanso.' },
];

export const BEST: Tip[] = [
  { label: 'Marque na hora', text: 'Leva segundos, e a conta do dia fica certa.' },
  { label: 'Pese-se umas 3 vezes por semana', text: 'De manhã, antes de comer. A linha de tendência importa mais que um dia.' },
  { label: 'Refaça a avaliação uma vez por mês', text: 'A dieta nova sempre usa a mais recente.' },
  { label: 'Não sabe onde fica? Toque em mim', text: 'Escreva “comi 2 ovos” ou “monta um treino de peito”. Nada muda sem você confirmar.' },
];

export type Topic = { title: string; items: Tip[]; open: { label: string; path: '/' | '/ajuda' | '/planejar' | '/treinos' | '/evolucao' | '/conversa' | '/diario' } };
export const TOPICS: Topic[] = [
  { title: 'Comida', open: { label: 'Abrir Hoje', path: '/' }, items: [
    { label: 'Trocar e ajustar', text: 'Toque no alimento para mudar a quantidade ou trocar por um parecido.' },
    { label: 'Comi algo fora do plano', text: 'Tire foto do prato, fale, leia o código de barras ou busque pelo nome.' },
    { label: 'Refeição livre', text: 'Para o dia de sair da dieta, sem perder a refeição do plano.' },
    { label: 'Dia em branco', text: 'Em Hoje, “Mudar o dia de hoje”: limpe o dia e some cada refeição conforme come.' },
    { label: 'Água', text: 'Some copos com um toque, em Hoje.' },
  ] },
  { title: 'Dieta', open: { label: 'Abrir Dieta', path: '/planejar' }, items: [
    { label: 'Dieta pronta', text: 'Montada com a sua avaliação e o que você gosta de comer.' },
    { label: 'Lista de compras', text: 'Sai da sua semana, e você marca o que já pegou.' },
  ] },
  { title: 'Treino', open: { label: 'Abrir Treino', path: '/treinos' }, items: [
    { label: 'Treino pronto ou do seu jeito', text: 'Responda e receba montado, ou escolha os exercícios.' },
    { label: 'Durante o treino', text: 'Descanso marcado, carga sugerida e aviso de recorde.' },
    { label: 'Semana leve', text: 'Quando o rendimento cai, eu pergunto o motivo e sugiro descansar.' },
  ] },
  { title: 'Evolução', open: { label: 'Abrir Evolução', path: '/evolucao' }, items: [
    { label: 'Peso, medidas e fotos', text: 'As fotos ficam só na sua conta.' },
    { label: 'Conquistas', text: 'Marcos por constância: treinos, dias seguidos e diário. Nunca por peso.' },
    { label: 'Resumo da semana', text: 'Dieta, treino e corpo em uma tela. Aos domingos, eu sugiro uma ideia para a próxima.' },
  ] },
  { title: 'Diário do dia', open: { label: 'Abrir o diário', path: '/diario' }, items: [
    { label: 'Café, álcool e estresse', text: 'Três toques por dia. Com o relógio ligado, eu mostro se mexem no seu sono.' },
  ] },
  { title: 'Ajuda e segurança', open: { label: 'Pedir ajuda', path: '/ajuda' }, items: [
    { label: 'Preciso de ajuda', text: 'Travou ou ficou com dúvida? Escreva em Mais, e a resposta chega no seu e-mail.' },
    { label: 'Versões anteriores', text: 'Mudou algo sem querer? Em Mais, Conta e dados, você volta a dieta, as avaliações e o diário a outro dia.' },
  ] },
  { title: 'Conversar comigo', open: { label: 'Falar com o Norbi', path: '/conversa' }, items: [
    { label: 'Pedir e perguntar', text: 'Registro comida, troco alimentos, monto treinos e respondo dúvidas com base em estudos.' },
  ] },
];

const ALL = 'Dieta, treino, evolução, fotos, diário e conversa funcionam aqui.';
const SAME: Tip = { label: 'A mesma conta em todo lugar', text: 'O que você anota aparece no celular e no computador, com o mesmo e-mail.' };
/** O que só o app Android faz. Os convites por e-mail usam a mesma lista (`docs/convite/gerar.mjs`). */
export const IPHONE_MISSING = [
  'Relógio: sono, energia, passos e gasto do dia.',
  'Aviso do fim do descanso com o Norbi fechado ou o celular bloqueado. Com o Norbi aberto, o som toca.',
  'Vibração ao marcar e no fim do descanso.',
  'Importar PDF no Nutri.',
  'Abrir sem internet.',
];
export const VERSIONS: Record<Version, { title: string; has: string; steps?: { title: string; list: string[] }; extra: Tip[]; install?: boolean }> = {
  iphone: {
    title: 'No seu iPhone', has: ALL,
    steps: { title: 'Deixe o Norbi com cara de app', list: [
      'Abra o Norbi no Safari.',
      'Toque em Compartilhar, o quadrado com a seta para cima. Se não aparecer, toque antes nos três pontinhos.',
      'Escolha “Adicionar à Tela de Início”.',
      'Abra pelo ícone do Norbi. Ele pode pedir o seu e-mail mais uma vez.',
    ] },
    extra: [SAME, { label: 'Lembretes', text: 'Refeição, água, treino e diário. Abra o Norbi pelo ícone dele e ligue em Mais, Conta e dados, Lembretes.' }, { label: 'O que ainda não tem no iPhone', text: IPHONE_MISSING.join(' ') }],
  },
  navegador: {
    title: 'No navegador', has: ALL, install: true,
    extra: [SAME, { label: 'Tem celular Android?', text: 'No app instalado, eu também leio o relógio. O arquivo chega pelo e-mail do Norbi.' }],
  },
  android: {
    title: 'No app Android', has: `${ALL} E algumas coisas só tem aqui:`,
    extra: [
      { label: 'Relógio', text: 'Sono, energia e passos do dia, e o gasto de cada treino, de relógios que gravam no Health Connect. Ligue em Mais, Conta e dados, Relógio.' },
      { label: 'Descanso do treino', text: 'O aviso chega mesmo com o Norbi fechado ou o celular bloqueado.' },
      { label: 'Lembretes', text: 'Refeição, água, treino e diário. Ligue em Mais, Conta e dados, Lembretes.' },
      SAME,
    ],
  },
};
