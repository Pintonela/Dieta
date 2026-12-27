import { readGoal, writeGoal, writeTrouble } from '@/data/look-storage';

/** A meta de passos fica só neste aparelho, com a conta que a escolheu: outra conta não a herda. */
let kept: string | null = null;
let read = false;
const watchers = new Set<() => void>();
export const watchGoal = (run: () => void) => {
  watchers.add(run);
  return () => { watchers.delete(run); };
};
export const currentGoal = () => {
  if (!read) kept = readGoal();
  read = true;
  return kept;
};
export function keepGoal(content: string) {
  kept = content;
  read = true;
  writeGoal(content);
  watchers.forEach((run) => run());
}

/** Saiu ou apagou a conta: a meta e a última falha guardadas para o pedido de ajuda não passam para a próxima pessoa. */
export function forgetPerson() {
  keepGoal('');
  writeTrouble('');
}
