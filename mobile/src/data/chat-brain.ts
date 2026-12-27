import type { useBrain } from '@/components/nutri-brain';
import { buildReadScript } from '@/data/cloud-workouts';
import type { TrainingReadResult } from '@/data/orbe-provider';
import { answerExercise, buildReadingPrompt, findExercises, readReading, type Intent } from '@/domain/chat';
import { answerQuestion } from '@/domain/ask';
import { goalsOf } from '@/domain/goals';
import { sourcesFor, topicsForQuestion, type Source } from '@/domain/nutri-brain';
import type { OrbeSnapshot } from '@/domain/orbe-state';
import { plainAnswer } from '@/domain/plain-answers';
import { NOT_WAIT, urgentAnswer } from '@/domain/urgent';
import { exercisesOf, historyOf, parseExercises, parseHistory, type ExerciseSummary } from '@/domain/training';
import type { Training } from '@/domain/workouts';

type Brain = ReturnType<typeof useBrain>;
type Read = (script: string) => Promise<TrainingReadResult>;
const messageOf = (cause: unknown) => (cause instanceof Error ? cause.message : 'Não foi possível concluir.');

/** Frase que as regras não entenderam. Só a frase vai para a IA; sem ela, o app diz o que sabe fazer. */
export async function readWithModel(brain: Brain, snapshot: OrbeSnapshot, text: string): Promise<Intent> {
  const help = 'Escreva, por exemplo, “comi 2 ovos”, “não tenho frango” ou uma pergunta. Os botões aqui embaixo também ajudam.';
  try {
    return readReading(snapshot, await brain.complete(buildReadingPrompt(text)), text) ?? { kind: 'say', text: `Não entendi bem. ${help}` };
  } catch (cause) {
    return { kind: 'say', text: `Não entendi, e a IA não pôde ajudar agora: ${messageOf(cause)}\n${help}` };
  }
}

export type NutriReply = { text: string; written: boolean; note: string | null; sources: Source[] };
/** Dúvida geral: mesmas fontes, instruções e conferência de citações da tela Perguntar. */
export async function askNutri(brain: Brain, snapshot: OrbeSnapshot, question: string): Promise<NutriReply> {
  const urgent = urgentAnswer(question) ?? plainAnswer(question);
  if (urgent) return { text: urgent, written: false, note: null, sources: [] };
  let sources: Source[] = [];
  let missing: string | null = null;
  try {
    const topics = topicsForQuestion(question, goalsOf(snapshot.measurements[0]?.focus));
    const gathered = await brain.gather(topics, question);
    sources = sourcesFor(question, topics, gathered);
    missing = gathered.failed.length ? `Não consegui ler: ${gathered.failed.join(', ')}.` : null;
    const { text, kind, invented } = await answerQuestion(brain.complete, question, sources);
    if (kind === 'fixed') return { text, written: false, note: null, sources: [] };
    if (kind === 'general') return { text, written: true, note: missing, sources: [] };
    return { text, written: true, note: [missing, invented ? 'Retirei citações de fontes que não existem. Confira a resposta com cuidado.' : null].filter(Boolean).join(' ') || null, sources };
  } catch (cause) {
    return { text: `${messageOf(cause)}${sources.length ? ' Veja o que as fontes dizem.' : ''} ${NOT_WAIT}`, written: false, note: missing, sources };
  }
}

const failed = (type: string) => new Error(type === 'login' ? 'Sua sessão terminou. Entre de novo em Mais.' : 'Não consegui ler o seu histórico agora. Tente de novo.');

/** Exercícios já feitos que combinam com a frase. Sem o histórico no servidor, valem os treinos do aparelho. */
export async function exercisesFor(read: Read, training: Training | null, text: string): Promise<ExerciseSummary[]> {
  if (!training?.sync) return findExercises(exercisesOf(training?.workouts ?? []), text);
  const answer = await read(buildReadScript('exercises'));
  if (answer.type !== 'loaded') throw failed(answer.type);
  return findExercises(parseExercises(answer.body), text);
}

export async function exerciseReply(read: Read, training: Training | null, { id, title }: Pick<ExerciseSummary, 'id' | 'title'>): Promise<string> {
  if (!training?.sync) return answerExercise(title, historyOf(training?.workouts ?? [], id), true);
  const answer = await read(buildReadScript(`exercise?id=${encodeURIComponent(id)}`));
  if (answer.type !== 'loaded') throw failed(answer.type);
  return answerExercise(title, parseHistory(answer.body), !training.sync.done);
}
