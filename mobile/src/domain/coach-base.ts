/**
 * O que treinadores conhecidos ensinam em público, resumido com palavras nossas e conferido no PubMed em 24/12/2026.
 * Prática de treinador não é prova: cada ideia traz o que os estudos dizem dela. Material pago e uso de hormônios ficam de fora.
 */
import type { Topic } from './goals.ts';

export type CoachIdea = { coach: string; topic: Topic; id: string; title: string; content: string; check: string; pmid: string | null; url: `https://${string}` };

/** Conversas públicas de Mr. Saizen (Ricardo Rocha) com Gustavo Darkside. A legenda automática não separa quem fala. */
const SAIZEN = 'Mr. Saizen (Ricardo Rocha), em conversa com Gustavo Darkside';
const VOLUME = 'https://www.youtube.com/watch?v=6ZufBAxmuRQ';
const SPLIT = 'https://www.youtube.com/watch?v=1QwJWCU7aBs';
const TCHELLOW = 'Coach Tchellow';
const MELLER = 'Samuel Meller';
const BIZZO = 'Vitor Bizzo';
const FIUZA = 'Lucas Fiuza';
const HALUCH = 'Dudu Haluch';

export const COACH_IDEAS: CoachIdea[] = [
  { coach: SAIZEN, topic: 'treino', id: 'coach-volume', url: VOLUME, pmid: '35291645', title: 'Volume que você consegue recuperar',
    content: 'Comece com poucas séries por músculo e suba aos poucos, até a recuperação piorar. Boa parte das pessoas fica bem entre 10 e 16 séries de trabalho por semana.',
    check: 'Combina com os estudos: uma revisão sugere de 12 a 20 séries semanais para homens jovens treinados. O melhor número varia de pessoa para pessoa.' },
  { coach: SAIZEN, topic: 'treino', id: 'coach-sessoes', url: VOLUME, pmid: '27102172', title: 'Dividir as séries na semana',
    content: 'Divida as séries de cada músculo em pelo menos dois treinos, para fazer todas com boa qualidade.',
    check: 'Combina com os estudos: 2 vezes por semana rendeu mais que 1.' },
  { coach: SAIZEN, topic: 'treino', id: 'coach-esforco', url: VOLUME, pmid: '38970765', title: 'Poucas séries, bem feitas',
    content: 'Uma série só conta quando chega perto da falha, com boa técnica. Aprender isso vem antes de fazer mais séries.',
    check: 'Combina em parte: chegar perto da falha ajuda o músculo a crescer, mas falhar em toda série não se mostrou melhor, e para força quase não muda.' },
  { coach: SAIZEN, topic: 'treino', id: 'coach-divisao', url: SPLIT, pmid: '38595233', title: 'Divisão conforme a fase',
    content: 'Quem começa vai melhor com corpo inteiro ou parte de cima e pernas. Quando a evolução trava, empurrar, puxar e pernas dá mais espaço para volume.',
    check: 'Os estudos não mostram uma divisão melhor quando o número de séries é igual. Escolha a que cabe na sua semana.' },
  { coach: SAIZEN, topic: 'treino', id: 'coach-sinais', url: VOLUME, pmid: null, title: 'Sinais de que passou do ponto',
    content: 'Carga parada por cerca de quatro semanas, dor nas articulações e sono ruim pedem menos volume ou outro exercício.',
    check: 'É experiência de treinador. Não achei um estudo que confirme esse prazo. Dor que continua pede um profissional de saúde.' },

  { coach: TCHELLOW, topic: 'treino', id: 'tchellow-falha', url: 'https://www.youtube.com/watch?v=9uJd5fs2tHI', pmid: '34542869', title: 'Poucas séries pedem experiência',
    content: 'Treinar com poucas séries funciona para quem já sabe chegar perto da falha. Quem está aprendendo ganha mais repetindo o movimento com um pouco mais de séries, porque costuma parar antes da hora.',
    check: 'Combina em parte: as pessoas erram a conta das repetições que sobram, mas em média por cerca de 1, com muita diferença entre os estudos. O palpite melhora perto da falha.' },
  { coach: TCHELLOW, topic: 'recomposicao', id: 'tchellow-ganho', url: 'https://www.youtube.com/watch?v=TuIV8SuS5s4', pmid: '37914977', title: 'Ganhar peso sem pressa',
    content: 'Na fase de ganhar músculo, subir 1 kg por semana não se sustenta. Aumente a comida aos poucos, guarde um pouco de apetite e veja a evolução pelo treino, não só pela balança.',
    check: 'Combina com os estudos: em 8 semanas, ganhar peso mais rápido aumentou principalmente a gordura. É um estudo pequeno.' },
  { coach: TCHELLOW, topic: 'recomposicao', id: 'tchellow-verduras', url: 'https://www.youtube.com/watch?v=TuIV8SuS5s4', pmid: '30638909', title: 'Verduras também para ganhar massa',
    content: 'Não corte legumes, verduras e frutas para abrir espaço para mais arroz e carne. Varie os tipos, porque as fibras ajudam a digestão.',
    check: 'Combina em parte: comer mais fibras faz bem à saúde em geral. O estudo não avaliou ganho de músculo.' },

  { coach: MELLER, topic: 'treino', id: 'meller-series', url: 'https://www.youtube.com/watch?v=tS8gJjbw780', pmid: '41343037', title: 'Séries conforme o seu esforço',
    content: 'Não existe um número fixo de séries. Quem treina o músculo mais vezes na semana e vai até a falha fica perto de 6 a 10 séries semanais. Quem deixa repetições sobrando costuma precisar de 12 a 20.',
    check: 'Combina em parte: mais séries dão mais músculo, com ganho cada vez menor. As duas faixas são a opinião do treinador, não um resultado desse estudo.' },
  { coach: MELLER, topic: 'emagrecimento', id: 'meller-ritmo', url: 'https://www.youtube.com/watch?v=ryLtMsMpNvE', pmid: '24864135', title: 'Emagrecer de 0,5% a 1% por semana',
    content: 'Para perder gordura guardando músculo, busque perder de 0,5% a 1% do peso por semana, com musculação. O ritmo mais lento é mais fácil de manter. Dá para somar as calorias da semana e comer um pouco mais nos dias de mais fome.',
    check: 'Combina com os estudos: uma revisão para fisiculturistas naturais recomenda a mesma faixa. Ela não garante que nenhum músculo se perca.' },

  { coach: BIZZO, topic: 'treino', id: 'bizzo-sessao', url: 'https://www.youtube.com/watch?v=rz-CJf6BatI', pmid: '43155272', title: 'Não juntar tudo em um dia',
    content: 'Se um músculo tem muitas séries na semana, divida em dois treinos. As últimas séries de um treino longo saem cansadas, e o retorno cai a partir de 10 a 12 séries no mesmo dia.',
    check: 'Combina com os estudos: o ganho extra ficou difícil de notar perto de 11 séries por treino, contando pela metade as que trabalham o músculo de forma indireta. Os autores pedem cautela com esse número.' },
  { coach: BIZZO, topic: 'treino', id: 'bizzo-carga', url: 'https://www.youtube.com/watch?v=KCjaqdK_plc', pmid: '36199287', title: 'A carga não sobe todo treino',
    content: 'Passar semanas sem aumentar a carga é normal para quem já treina há tempo. Treine perto da falha e tente uma repetição a mais, sem se cobrar em todo treino.',
    check: 'Combina em parte: em 8 semanas, subir repetições ou subir carga deu resultados parecidos. O estudo não testou ficar sem subir nenhuma das duas.' },

  { coach: FIUZA, topic: 'treino', id: 'fiuza-frequencia', url: 'https://www.youtube.com/watch?v=MyaC__mh26U', pmid: '41343037', title: 'Poucas séries, mais vezes na semana',
    content: 'As primeiras séries do treino valem mais que as últimas. Por isso, em vez de juntar muitas em um dia, faça poucas e bem feitas, de 2 a 3 vezes por semana, com corpo inteiro ou parte de cima e pernas.',
    check: 'Combina em parte: cada série extra rende menos, mas mais séries na semana ainda deram mais músculo. Treinar mais vezes, sozinho, não mostrou um efeito claro no tamanho do músculo.' },
  { coach: FIUZA, topic: 'treino', id: 'fiuza-simples', url: 'https://www.youtube.com/watch?v=hJ9S5V7gORI', pmid: '38595233', title: 'O simples que você consegue seguir',
    content: 'Escolha uma divisão de que você goste, cuide primeiro da execução e acompanhe o progresso sem deixar que ele mande em tudo. Técnicas complicadas mudam pouco para quem já treina e come bem.',
    check: 'Combina em parte: com o mesmo número de séries, corpo inteiro e treino dividido deram ganhos parecidos. O estudo não comparou execução nem técnicas complicadas.' },

  { coach: HALUCH, topic: 'alimentacao', id: 'haluch-ordem', url: 'https://duduhaluch.com.br/modulacao-de-gorduras-na-dieta-dudu/', pmid: '28630601', title: 'Calorias primeiro, macros depois',
    content: 'As calorias do dia pesam mais no resultado. Depois vem a proteína, perto de 2 g por kg para quem treina, as gorduras entre 20% e 30% das calorias, e os carboidratos completam o que falta.',
    check: 'Combina com os estudos: dietas com proporções bem diferentes de gordura e carboidrato funcionam de forma parecida, e o sucesso a longo prazo depende de conseguir seguir. Para músculo, o ganho médio com proteína parou perto de 1,6 g por kg.' },
];

/** Os treinadores que já vêm com o app, na ordem em que aparecem. */
export const COACHES = [...new Set(COACH_IDEAS.map(({ coach }) => coach))];
