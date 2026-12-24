/** Completa os treinos recentes com as páginas mais antigas guardadas no servidor, só pelo tempo em que a tela precisa. */
import { useEffect, useState } from 'react';

import { buildReadScript } from './cloud-workouts';
import { useOrbe } from './orbe-provider';
import { joinWorkouts, parseTraining, reachesBefore, type Training } from '@/domain/workouts';

/** 20 treinos por página: cobre 12 semanas até para quem treina duas vezes por dia. */
const MAX_PAGES = 10;

type Read = ReturnType<typeof useOrbe>['readTraining'];

/** Uma falha no meio devolve o que já chegou, ainda marcado como incompleto. */
export async function readSince(training: Training, since: Date, read: Read): Promise<Training> {
  let result = training;
  for (let page = 0; page < MAX_PAGES && result.next && !reachesBefore(result, since); page += 1) {
    const answer = await read(buildReadScript(`workouts?limit=20&before=${encodeURIComponent(result.next)}`));
    if (answer.type !== 'loaded') break;
    try {
      const older = parseTraining(answer.body);
      const next = older.next ?? null;
      result = { ...result, workouts: joinWorkouts(result.workouts, older.workouts), next, more: next !== null || training.sync?.done === false };
    } catch {
      break;
    }
  }
  return result;
}

/** Treinos com o histórico desde `days` dias atrás; enquanto busca, os que o app já tem. */
export function useTrainingSince(days: number): Training | null {
  const { training, readTraining } = useOrbe();
  const [full, setFull] = useState<{ from: string; training: Training } | null>(null);
  useEffect(() => {
    if (!training?.next) return;
    let active = true;
    const today = new Date();
    readSince(training, new Date(today.getFullYear(), today.getMonth(), today.getDate() - days), readTraining)
      .then((result) => active && setFull({ from: training.fetchedAt, training: result }));
    return () => { active = false; };
    // `readTraining` muda a cada desenho; a leitura só recomeça quando chegam treinos novos.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [training?.fetchedAt, days]);
  return training && full?.from === training.fetchedAt ? full.training : training;
}
