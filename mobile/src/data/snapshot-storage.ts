import { File, Paths } from 'expo-file-system';

const file = () => new File(Paths.document, 'orbe-snapshot.json');
const reportFile = () => new File(Paths.cache, 'relatorio-de-evolucao.pdf');
const shoppingFile = () => new File(Paths.document, 'orbe-compras.json');

const plansFile = () => new File(Paths.document, 'orbe-meus-treinos.json');
const careFile = () => new File(Paths.document, 'orbe-cuidados.json');
const lightFile = () => new File(Paths.document, 'orbe-semana-leve.json');
const remindersFile = () => new File(Paths.document, 'orbe-lembretes.json');
const talkFile = () => new File(Paths.document, 'orbe-domingo.txt');
const seenFile = () => new File(Paths.document, 'orbe-conquistas.json');
const liveFile = () => new File(Paths.document, 'orbe-treino.json');

export async function readSnapshot(): Promise<string | null> {
  const target = file();
  return target.exists ? target.text() : null;
}

/** Cópias temporárias de fotos: só apaga o que está na pasta temporária do próprio app. */
export async function discardCached(uri: string) {
  if (!uri.startsWith(Paths.cache.uri)) return;
  const target = new File(uri);
  if (target.exists) await target.delete();
}

export async function writeSnapshot(content: string) {
  const target = file();
  if (!target.exists) target.create();
  await target.write(content);
}

/** Apaga tudo o que o app guarda, inclusive as marcações de compra, o treino aberto e o último relatório em PDF. */
export async function deleteSnapshot() {
  for (const target of [file(), shoppingFile(), reportFile(), liveFile(), plansFile(), careFile(), lightFile(), guideFile(), consentFile(), remindersFile(), seenFile(), talkFile()]) if (target.exists) await target.delete();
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

/** Último dia em que a conversa de domingo foi vista. */
export async function readTalk(): Promise<string | null> {
  const target = talkFile();
  return target.exists ? target.text() : null;
}

export async function keepTalk(date: string) {
  const target = talkFile();
  if (!target.exists) target.create();
  await target.write(date);
}

/** Rotinas e treinos montados. Este arquivo é a cópia do aparelho; `use-saved.ts` cuida da nuvem. */
export async function readPlans(): Promise<string | null> {
  const target = plansFile();
  return target.exists ? target.text() : null;
}

export async function writePlans(content: string) {
  const target = plansFile();
  if (!target.exists) target.create();
  await target.write(content);
}

/** O que a pessoa contou do próprio corpo: fica só neste aparelho. */
export async function readLight(): Promise<string | null> {
  const target = lightFile();
  return target.exists ? target.text() : null;
}

export async function writeLight(content: string) {
  const target = lightFile();
  if (!target.exists) target.create();
  await target.write(content);
}

export async function readCare(): Promise<string | null> {
  const target = careFile();
  return target.exists ? target.text() : null;
}

export async function writeCare(content: string) {
  const target = careFile();
  if (!target.exists) target.create();
  await target.write(content);
}

/** Se a pessoa já viu as boas-vindas. Não é dado dela: continua depois de remover os dados. */
export const sawWelcome = async () => new File(Paths.document, 'orbe-boas-vindas').exists;
export async function keepWelcome() {
  const target = new File(Paths.document, 'orbe-boas-vindas');
  if (!target.exists) target.create();
}

/** Se esta conta já viu a apresentação e pode ir direto à primeira avaliação. Some ao trocar de conta. */
const guideFile = () => new File(Paths.document, 'orbe-primeira-avaliacao');
export const sawGuide = async () => guideFile().exists;
export async function keepGuide() {
  const target = guideFile();
  if (!target.exists) target.create();
}

/** Treino em andamento: fica só neste aparelho até ser concluído. */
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

/** Aceite do termo de privacidade, para não perguntar de novo sem internet. O registro que vale é o do servidor. */
const consentFile = () => new File(Paths.document, 'orbe-termo.json');
export async function readConsent(): Promise<string | null> {
  const target = consentFile();
  return target.exists ? target.text() : null;
}
export async function keepConsent(content: string) {
  const target = consentFile();
  if (!target.exists) target.create();
  await target.write(content);
}

/** Conquistas já vistas, para comemorar cada uma só uma vez. */
export async function readSeen(): Promise<string | null> {
  const target = seenFile();
  return target.exists ? target.text() : null;
}
export async function keepSeen(content: string) {
  const target = seenFile();
  if (!target.exists) target.create();
  await target.write(content);
}
