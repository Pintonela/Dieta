import { File, Paths } from 'expo-file-system';

const file = () => new File(Paths.document, 'orbe-snapshot.json');
const reportFile = () => new File(Paths.cache, 'relatorio-de-evolucao.pdf');
const shoppingFile = () => new File(Paths.document, 'orbe-compras.json');

const plansFile = () => new File(Paths.document, 'orbe-meus-treinos.json');
const careFile = () => new File(Paths.document, 'orbe-cuidados.json');
const draftFile = () => new File(Paths.document, 'orbe-rascunho.json');
const lightFile = () => new File(Paths.document, 'orbe-semana-leve.json');
const remindersFile = () => new File(Paths.document, 'orbe-lembretes.json');
const shortFile = () => new File(Paths.document, 'orbe-refeicoes-curtas');
const talkFile = () => new File(Paths.document, 'orbe-domingo.txt');
const seenFile = () => new File(Paths.document, 'orbe-conquistas.json');
const liveFile = () => new File(Paths.document, 'orbe-treino.json');

const sideOf = (target: File) => new File(`${target.uri}.novo`);
/** O Android apaga o antigo e depois renomeia o novo. Se o app morrer entre os dois, o que vale está ao lado. */
async function textOf(target: File): Promise<string | null> {
  if (target.exists) return target.text();
  const side = sideOf(target);
  return side.exists ? side.text() : null;
}
async function remove(target: File) {
  for (const entry of [sideOf(target), target]) if (entry.exists) await entry.delete();
}

export async function readSnapshot(): Promise<string | null> {
  const target = file();
  return textOf(target);
}

/** Cópias temporárias de fotos: só apaga o que está na pasta temporária do próprio app. */
export async function discardCached(uri: string) {
  if (!uri.startsWith(Paths.cache.uri)) return;
  const target = new File(uri);
  if (target.exists) await target.delete();
}

/** Grava ao lado e só então troca: faltar bateria ou espaço no meio não estraga a cópia que já existia. */
async function replaceFile(target: File, content: string) {
  const next = sideOf(target);
  if (next.exists) {
    if (target.exists) await next.delete();
    else await next.move(target);
  }
  // O `move` muda o endereço do próprio objeto: a partir daqui, um novo.
  return writeAside(sideOf(target), target, content);
}
async function writeAside(next: File, target: File, content: string) {
  next.create();
  await next.write(content);
  await next.move(target, { overwrite: true });
}

export const writeSnapshot = (content: string) => replaceFile(file(), content);

/** Apaga tudo o que o app guarda, inclusive as marcações de compra, o treino aberto e o último relatório em PDF. */
export async function deleteSnapshot() {
  for (const target of [file(), shoppingFile(), reportFile(), liveFile(), plansFile(), careFile(), lightFile(), guideFile(), consentFile(), remindersFile(), seenFile(), talkFile(), draftFile(), shortFile()]) await remove(target);
}

/** Marcações da lista de compras: ficam só neste aparelho. */
export async function readShopping(): Promise<string | null> {
  const target = shoppingFile();
  return textOf(target);
}

export async function writeShopping(content: string) {
  const target = shoppingFile();
  if (!target.exists) target.create();
  await target.write(content);
}

/** Último dia em que a conversa de domingo foi vista. */
export async function readTalk(): Promise<string | null> {
  const target = talkFile();
  return textOf(target);
}

export async function keepTalk(date: string) {
  const target = talkFile();
  if (!target.exists) target.create();
  await target.write(date);
}

/** Rotinas e treinos montados. Este arquivo é a cópia do aparelho; `use-saved.ts` cuida da nuvem. */
export async function readPlans(): Promise<string | null> {
  const target = plansFile();
  return textOf(target);
}

export const writePlans = (content: string) => replaceFile(plansFile(), content);

/** Avaliação que está sendo preenchida; `null` apaga. */
export const readDraft = () => textOf(draftFile());
export const writeDraft = (content: string | null) => (content === null ? remove(draftFile()) : replaceFile(draftFile(), content));

/** O que a pessoa contou do próprio corpo: fica só neste aparelho. */
export async function readLight(): Promise<string | null> {
  const target = lightFile();
  return textOf(target);
}

export async function writeLight(content: string) {
  const target = lightFile();
  if (!target.exists) target.create();
  await target.write(content);
}

export async function readCare(): Promise<string | null> {
  const target = careFile();
  return textOf(target);
}

export const writeCare = (content: string) => replaceFile(careFile(), content);

/** Se a pessoa já viu as boas-vindas. Não é dado dela: continua depois de remover os dados. */
export const sawWelcome = async () => new File(Paths.document, 'orbe-boas-vindas').exists;
export async function keepWelcome() {
  const target = new File(Paths.document, 'orbe-boas-vindas');
  if (!target.exists) target.create();
}

/** Se esta conta já viu a apresentação e pode ir direto à primeira avaliação. Some ao trocar de conta. */
const guideFile = () => new File(Paths.document, 'orbe-primeira-avaliacao');
/** Refeições encolhidas em Hoje. */
export const readShortMeals = async () => shortFile().exists;
export const keepShortMeals = (short: boolean) => (short ? replaceFile(shortFile(), '1') : remove(shortFile()));

export const sawGuide = async () => guideFile().exists;
export async function keepGuide() {
  const target = guideFile();
  if (!target.exists) target.create();
}

/** Treino em andamento: fica só neste aparelho até ser concluído. */
export async function readLive(): Promise<string | null> {
  const target = liveFile();
  return textOf(target);
}

export async function writeLive(content: string | null) {
  const target = liveFile();
  if (content === null) {
    await remove(target);
    return;
  }
  await replaceFile(target, content);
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
  return textOf(target);
}
export async function keepConsent(content: string) {
  const target = consentFile();
  if (!target.exists) target.create();
  await target.write(content);
}

/** Conquistas já vistas, para comemorar cada uma só uma vez. */
export async function readSeen(): Promise<string | null> {
  const target = seenFile();
  return textOf(target);
}
export async function keepSeen(content: string) {
  const target = seenFile();
  if (!target.exists) target.create();
  await target.write(content);
}
