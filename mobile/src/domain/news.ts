/** O que mudou, da mais nova para a mais antiga, em palavras de quem usa. Ao publicar algo que a pessoa vê, acrescente aqui. */
export type News = { date: string; items: string[] };
export const NEWS: News[] = [
  { date: '2026-12-25', items: [
    'Conquistas por constância, em Evolução.',
    'O Norbi abre mais rápido no navegador.',
    'Guia “Como usar o Norbi”.',
    'No Android: atualização por dentro do app, vibração ao marcar e gasto do treino pelo relógio.',
  ] },
  { date: '2026-12-24', items: ['Diário rápido de café, álcool e estresse.', 'Lembretes no app Android.', 'Falar o que comi.'] },
];
