import { File, Paths } from 'expo-file-system';

const file = () => new File(Paths.document, 'orbe-aparencia');

/** Leitura direta: a cor precisa estar certa já na primeira tela. */
export function readLook(): string | null {
  try {
    const target = file();
    return target.exists ? target.textSync() : null;
  } catch {
    return null;
  }
}

export function keepLook(look: string) {
  const target = file();
  if (!target.exists) target.create();
  void Promise.resolve(target.write(look)).catch(() => {});
}

export const paintBrowser = (_background: string) => {};

const trouble = () => new File(Paths.document, 'orbe-falha');
/** A última falha, para o pedido de ajuda: fechar e abrir o app não a perde. */
export function readTrouble(): string | null {
  try {
    const target = trouble();
    return target.exists ? target.textSync() : null;
  } catch {
    return null;
  }
}
export function writeTrouble(content: string) {
  try {
    const target = trouble();
    if (!target.exists) target.create();
    void Promise.resolve(target.write(content)).catch(() => {});
  } catch { /* Sem espaço no aparelho: a falha só não vai junto. */ }
}

const goal = () => new File(Paths.document, 'orbe-meta-passos');
export function readGoal(): string | null {
  try {
    const target = goal();
    return target.exists ? target.textSync() : null;
  } catch {
    return null;
  }
}
export function writeGoal(content: string) {
  try {
    const target = goal();
    if (!target.exists) target.create();
    void Promise.resolve(target.write(content)).catch(() => {});
  } catch { /* Sem espaço, vale até fechar o app. */ }
}
