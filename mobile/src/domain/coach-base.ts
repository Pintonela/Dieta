/**
 * O que treinadores conhecidos ensinam em público, resumido com palavras nossas e conferido no PubMed em 24/12/2026.
 * Prática de treinador não é prova: cada ideia traz o que os estudos dizem dela. Material pago e uso de hormônios ficam de fora.
 */
export type CoachIdea = { id: string; title: string; content: string; check: string; pmid: string | null; url: `https://${string}` };

/** Conversas públicas de Mr. Saizen (Ricardo Rocha) com Gustavo Darkside. A legenda automática não separa quem fala. */
export const COACH_NAME = 'Mr. Saizen (Ricardo Rocha), em conversa com Gustavo Darkside';
const VOLUME = 'https://www.youtube.com/watch?v=6ZufBAxmuRQ';
const SPLIT = 'https://www.youtube.com/watch?v=1QwJWCU7aBs';

export const COACH_IDEAS: CoachIdea[] = [
  { id: 'coach-volume', url: VOLUME, pmid: '35291645', title: 'Volume que você consegue recuperar',
    content: 'Comece com poucas séries por músculo e suba aos poucos, até a recuperação piorar. Boa parte das pessoas fica bem entre 10 e 16 séries de trabalho por semana.',
    check: 'Combina com os estudos: uma revisão sugere de 12 a 20 séries semanais para homens jovens treinados. O melhor número varia de pessoa para pessoa.' },
  { id: 'coach-sessoes', url: VOLUME, pmid: '27102172', title: 'Dividir as séries na semana',
    content: 'Divida as séries de cada músculo em pelo menos dois treinos, para fazer todas com boa qualidade.',
    check: 'Combina com os estudos: 2 vezes por semana rendeu mais que 1.' },
  { id: 'coach-esforco', url: VOLUME, pmid: '38970765', title: 'Poucas séries, bem feitas',
    content: 'Uma série só conta quando chega perto da falha, com boa técnica. Aprender isso vem antes de fazer mais séries.',
    check: 'Combina em parte: chegar perto da falha ajuda o músculo a crescer, mas falhar em toda série não se mostrou melhor, e para força quase não muda.' },
  { id: 'coach-divisao', url: SPLIT, pmid: '38595233', title: 'Divisão conforme a fase',
    content: 'Quem começa vai melhor com corpo inteiro ou parte de cima e pernas. Quando a evolução trava, empurrar, puxar e pernas dá mais espaço para volume.',
    check: 'Os estudos não mostram uma divisão melhor quando o número de séries é igual. Escolha a que cabe na sua semana.' },
  { id: 'coach-sinais', url: VOLUME, pmid: null, title: 'Sinais de que passou do ponto',
    content: 'Carga parada por cerca de quatro semanas, dor nas articulações e sono ruim pedem menos volume ou outro exercício.',
    check: 'É experiência de treinador. Não achei um estudo que confirme esse prazo. Dor que continua pede um profissional de saúde.' },
];
