/** O que mudou, da mais nova para a mais antiga, em palavras de quem usa. Ao publicar algo que a pessoa vê, acrescente aqui. */
export type News = { date: string; items: string[] };
export const NEWS: News[] = [
  { date: '2026-12-26', items: [
    'Endereço novo: appnorbi.com.br. Na primeira vez, entre de novo com o seu e-mail.',
    'Ícone novo: um “N” que vira o Norbi quando você abre a apresentação.',
    'Visual novo, com cores mais claras.',
    'Água, proteína, carboidratos, gorduras e fibras mais fáceis de ver em Hoje.',
    'Conversa de domingo: um resumo da semana e uma ideia, que só vale se você aceitar.',
    'Dieta com dois cardápios na semana, medidas em colheres e conchas e um doce pequeno, se você quiser.',
    'Treino: escolha o que é prioridade, veja como fazer durante o treino, dê nota a cada série e use a back-off.',
    'Cronômetro do descanso solto na tela: arraste para onde quiser. No app Android novo, ele também aparece nas notificações.',
    'Treinos mais seguros para quem começa e a partir dos 60 anos, e treino em casa com elástico.',
    'Lembretes também no iPhone, com o Norbi na Tela de Início.',
    'Botão “Preciso de ajuda”, em Mais.',
  ] },
  { date: '2026-12-24', items: ['Diário rápido de café, álcool e estresse.', 'Lembretes no app Android.', 'Falar o que comi.'] },
];
