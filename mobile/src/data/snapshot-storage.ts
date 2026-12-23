import { File, Paths } from 'expo-file-system';

const file = () => new File(Paths.document, 'orbe-snapshot.json');

export async function readSnapshot(): Promise<string | null> {
  const target = file();
  return target.exists ? target.text() : null;
}

export async function writeSnapshot(content: string) {
  const target = file();
  if (!target.exists) target.create();
  await target.write(content);
}

export async function deleteSnapshot() {
  const target = file();
  if (target.exists) await target.delete();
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
