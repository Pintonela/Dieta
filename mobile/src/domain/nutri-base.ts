import type { Topic } from './goals.ts';

/**
 * Conhecimento com que o ORBE Nutri já nasce. Resumos próprios, conferidos no resumo de cada estudo no PubMed em 23/12/2026.
 * Só entra aqui o que a fonte afirma; o limite de cada estudo vai junto.
 */
export type Principle = { id: string; topic: Topic; title: string; content: string; pmid: string; source: string };

export const BASE: Principle[] = [
  { id: 'proteina-total', topic: 'proteina', pmid: '28698222', source: 'Morton e colaboradores, 2018 (metanálise, 49 estudos)', title: 'Proteína por dia para ganhar músculo',
    content: 'Com musculação, a proteína ajuda a ganhar massa magra até cerca de 1,6 g por kg de peso por dia. Acima disso, em média, não houve ganho extra.' },
  { id: 'proteina-adultos', topic: 'proteina', pmid: '35187864', source: 'Revisão com metanálise de 2022 (74 ensaios)', title: 'Tamanho do efeito da proteína',
    content: 'Em adultos saudáveis com menos de 65 anos que treinam, o efeito apareceu a partir de 1,6 g por kg por dia. O ganho extra é pequeno: o treino continua sendo o principal.' },
  { id: 'proteina-refeicao', topic: 'proteina', pmid: '28919842', source: 'Posição da Sociedade Internacional de Nutrição Esportiva (ISSN), 2017', title: 'Proteína dividida nas refeições',
    content: 'Doses de 20 a 40 g de proteína, ou 0,25 a 0,40 g por kg, a cada 3 ou 4 horas parecem as mais favoráveis. Mudar só o número de refeições tem pouco efeito no peso.' },
  { id: 'proteina-deficit', topic: 'emagrecimento', pmid: '26817506', source: 'Longland e colaboradores, 2016 (ensaio controlado)', title: 'Mais proteína durante o déficit',
    content: 'Em déficit forte, com treino intenso 6 dias por semana, 2,4 g de proteína por kg preservou e aumentou mais massa magra e reduziu mais gordura do que 1,2 g por kg. É um único estudo.' },
  { id: 'proteina-magros', topic: 'emagrecimento', pmid: '24092765', source: 'Helms e colaboradores, 2014 (revisão sistemática)', title: 'Atletas magros em dieta',
    content: 'Atletas magros e treinados, em restrição de calorias, provavelmente precisam de 2,3 a 3,1 g de proteína por kg de massa magra. Não vale automaticamente para quem não é atleta.' },
  { id: 'deficit-limite', topic: 'emagrecimento', pmid: '34623696', source: 'Metanálise de 2022 sobre déficit e musculação', title: 'Tamanho do déficit',
    content: 'Déficit prolongado atrapalha o ganho de massa magra, mas não o de força. Perto de 500 kcal por dia de déficit, o ganho de massa magra deixou de acontecer. Para preservar músculo, evite passar disso.' },
  { id: 'ritmo-perda', topic: 'recomposicao', pmid: '21558571', source: 'Garthe e colaboradores, 2011 (ensaio com 24 atletas)', title: 'Emagrecer devagar para ganhar músculo',
    content: 'Atletas que perderam cerca de 0,7% do peso por semana, com musculação, ganharam massa magra. O grupo mais rápido apenas a manteve. É um estudo pequeno.' },
  { id: 'treino-volume', topic: 'treino', pmid: '27433992', source: 'Schoenfeld e colaboradores, 2017 (metanálise, 15 estudos)', title: 'Séries por semana',
    content: 'Mais séries semanais por músculo produziram mais ganho de massa, em proporção ao volume. A comparação entre menos de 5, de 5 a 9 e 10 ou mais séries mostrou essa tendência.' },
  { id: 'treino-frequencia', topic: 'treino', pmid: '27102172', source: 'Schoenfeld e colaboradores, 2016 (metanálise)', title: 'Frequência por músculo',
    content: 'Com o mesmo volume, treinar cada músculo 2 vezes por semana trouxe mais ganho do que 1 vez. Não ficou claro se 3 vezes é melhor do que 2.' },
  { id: 'treino-series', topic: 'treino', pmid: '37414459', source: 'Revisão com metanálise em rede de 2023', title: 'O que mais funciona no treino',
    content: 'Todas as formas de musculação superaram não treinar. Para hipertrofia, a primeira da lista foi carga mais alta, várias séries e 2 treinos por semana; o que mais pesou foi fazer várias séries.' },
];
