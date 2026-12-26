/** Primeira avaliação em conversa: uma pergunta por vez, nenhuma obrigatória. As contas são as mesmas da avaliação completa. */
type Form = Record<string, string>;
export type Ask = { id: 'goal' | 'body' | 'about' | 'activity' | 'tape' | 'training' | 'food' | 'health'; title: string; text: string; fields: string[] };

export const ASKS: Ask[] = [
  { id: 'goal', title: 'O que você quer?', text: 'Escolha até três, começando pelo mais importante. A sua dieta e o seu treino partem daqui.', fields: ['primary', 'secondary', 'tertiary'] },
  { id: 'health', title: 'Tem algo de saúde que eu preciso saber?', text: 'Marque o que vale para você. Assim eu sei quando a sua dieta precisa de um profissional.', fields: ['health'] },
  { id: 'body', title: 'Quanto você pesa e mede?', text: 'Vale o último número que você lembra. Depois a gente acompanha juntos.', fields: ['weight', 'height'] },
  { id: 'about', title: 'Me conta de você', text: 'Com a idade e a categoria, eu calculo quanta energia você gasta por dia.', fields: ['age', 'sex'] },
  { id: 'activity', title: 'Como é o seu dia?', text: 'Pense na semana inteira: trabalho, caminhada e treino.', fields: ['activityLevel'] },
  { id: 'training', title: 'Quando dá para treinar?', text: 'Marque os dias que cabem na sua rotina.', fields: ['trainingDays', 'trainingLevel'] },
  { id: 'food', title: 'Tem algo que você não pode comer?', text: 'Alergia, intolerância ou o que você evita. Se não tiver nada, é só pular.', fields: ['foodRestrictions'] },
  { id: 'tape', title: 'Tem uma fita métrica aí?', text: 'Com ela eu estimo a sua gordura corporal. Sem fita, é só pular e medir outro dia.', fields: ['abdomen', 'waist', 'hip', 'neck'] },
];

/** O método com fita usa estas medidas. */
export const TAPE_FIELDS: Record<string, string[]> = { male: ['abdomen', 'neck'], female: ['waist', 'hip', 'neck'] };

/** Onde passar a fita: o ponto errado muda o resultado mais do que a conta. */
const TAPE_HOW: Record<string, string> = {
  abdomen: 'Abdômen: na altura do umbigo, com a fita reta em volta do corpo. Não meça na parte mais fina da cintura.',
  waist: 'Cintura: na parte mais fina, entre as costelas e o umbigo.',
  hip: 'Quadril: na parte mais larga do bumbum, com os pés juntos.',
  neck: 'Pescoço: logo abaixo do pomo de adão, olhando para a frente e com os ombros soltos.',
};
export const tapeGuide = (sex?: string) => TAPE_FIELDS[sex ?? '']?.length ? [
  ...TAPE_FIELDS[sex!].map((id) => TAPE_HOW[id]),
  'Solte o ar normalmente e não encolha a barriga. A fita encosta na pele, sem apertar.',
  'Meça duas vezes e use a média. Um centímetro a mais ou a menos já muda o resultado.',
] : [];

/** Erro padrão da equação da Navy, em pontos de gordura (Hodgdon e Beckett, 1984). Cerca de 2 em cada 3 pessoas ficam dentro dele. */
export const TAPE_ERROR = 3.5;
export const tapeRange = (bodyFat: number): [number, number] => [Math.max(1, Math.round(bodyFat - TAPE_ERROR)), Math.round(bodyFat + TAPE_ERROR)];

export const isAnswered = ({ fields }: Ask, form: Form) => fields.some((id) => form[id]?.trim());

/** Só diz que mediu com fita quem preencheu alguma medida dela. */
export function finalForm(form: Form): Form {
  return { ...form, method: ASKS.some((ask) => ask.id === 'tape' && isAnswered(ask, form)) ? 'navy' : '' };
}
