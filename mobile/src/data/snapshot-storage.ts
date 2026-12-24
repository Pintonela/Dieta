import { File, Paths } from 'expo-file-system';

const file = () => new File(Paths.document, 'orbe-snapshot.json');
const reportFile = () => new File(Paths.cache, 'relatorio-de-evolucao.pdf');
const shoppingFile = () => new File(Paths.document, 'orbe-compras.json');

const liveFile = () => new File(Paths.document, 'orbe-treino.json');

export async function readSnapshot(): Promise<string | null> {
  const target = file();
  return target.exists ? target.text() : null;
}

export async function writeSnapshot(content: string) {
  const target = file();
  if (!target.exists) target.create();
  await target.write(content);
}

/** Apaga tudo o que o app guarda, inclusive as marcações de compra, o treino aberto e o último relatório em PDF. */
export async function deleteSnapshot() {
  for (const target of [file(), shoppingFile(), reportFile(), liveFile()]) if (target.exists) await target.delete();
}

/** Marcações da lista de compras: ficam só neste aparelho. */
export async function readShopping(): Promise<string | null> {
  const target = shoppingFile();
  return target.exists ? target.text() : null;
}

export async function writeShopping(content: string) {
  const target = shoppingFile();
  if (!target.exists) target.create();
  await target.write(content);
}

/** Treino em andamento: fica só neste aparelho até ir para o Hevy. */
export async function readLive(): Promise<string | null> {
  const target = liveFile();
  return target.exists ? target.text() : null;
}

export async function writeLive(content: string | null) {
  const target = liveFile();
  if (content === null) {
    if (target.exists) await target.delete();
    return;
  }
  if (!target.exists) target.create();
  await target.write(content);
}

/**
 * Abre o seletor de arquivos e devolve o texto, ou null se a pessoa cancelar.
 * Não usar expo-document-picker aqui: no Expo Go ele copia para uma pasta que o app não pode ler.
 */
export async function pickBackupText(): Promise<string | null> {
  // Alguns gerenciadores do Android não identificam .json; o conteúdo é validado depois.
  const picked = await File.pickFileAsync({ mimeTypes: '*/*' });
  return picked.canceled ? null : picked.result.text();
}
