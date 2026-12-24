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
