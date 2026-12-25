import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

/** Cria o arquivo na pasta temporária, abre o menu de compartilhar e apaga a cópia em seguida. */
export async function saveFile(name: string, parts: string[]) {
  if (!(await Sharing.isAvailableAsync())) throw new Error('Este aparelho não permite compartilhar arquivos.');
  const target = new File(Paths.cache, name);
  if (target.exists) await target.delete();
  target.create();
  try {
    await target.write(parts.join(''));
    await Sharing.shareAsync(target.uri, { mimeType: 'application/json', dialogTitle: 'Guardar os meus dados' });
  } finally {
    if (target.exists) await target.delete();
  }
}
