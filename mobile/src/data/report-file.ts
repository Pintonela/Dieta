import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

/** Cria o PDF no aparelho e abre o menu de compartilhar. Nada sai sem a pessoa escolher o destino. */
export async function exportReport(html: string) {
  if (!(await Sharing.isAvailableAsync())) throw new Error('Este aparelho não permite compartilhar arquivos.');
  let uri: string;
  try {
    // A4 em pontos.
    ({ uri } = await Print.printToFileAsync({ html, width: 595, height: 842 }));
  } catch {
    throw new Error('Não foi possível criar o PDF. Tente de novo.');
  }
  // Nome fixo: fica só o último relatório guardado, e quem recebe entende o que é.
  try {
    const target = new File(Paths.cache, 'relatorio-de-evolucao.pdf');
    await new File(uri).move(target, { overwrite: true });
    uri = target.uri;
  } catch {
    // Sem renomear, compartilha o arquivo como foi criado.
  }
  try {
    await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: 'Compartilhar relatório' });
  } catch {
    throw new Error('O PDF foi criado, mas não consegui abrir o compartilhamento. Tente de novo.');
  }
}
