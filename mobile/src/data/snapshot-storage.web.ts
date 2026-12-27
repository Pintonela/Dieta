import * as DocumentPicker from 'expo-document-picker';

/** Versão usada apenas na prévia pelo navegador. */
const KEY = 'orbe-snapshot';
const SHOPPING_KEY = 'orbe-compras';
const LIVE_KEY = 'orbe-treino';
const PLANS_KEY = 'orbe-meus-treinos';
const CARE_KEY = 'orbe-cuidados';
const LIGHT_KEY = 'orbe-semana-leve';
const SEEN_KEY = 'orbe-conquistas';
const GUIDE_KEY = 'orbe-primeira-avaliacao';
const DRAFT_KEY = 'orbe-rascunho';
const CONSENT_KEY = 'orbe-termo';

export async function readSnapshot() {
  return localStorage.getItem(KEY);
}

export async function writeSnapshot(content: string) {
  localStorage.setItem(KEY, content);
}

export async function deleteSnapshot() {
  localStorage.removeItem(KEY);
  localStorage.removeItem(SHOPPING_KEY);
  localStorage.removeItem(LIVE_KEY);
  localStorage.removeItem(PLANS_KEY);
  localStorage.removeItem(CARE_KEY);
  localStorage.removeItem(LIGHT_KEY);
  localStorage.removeItem('orbe-domingo');
  localStorage.removeItem(GUIDE_KEY);
  localStorage.removeItem(SEEN_KEY);
  localStorage.removeItem('orbe-lembretes');
  localStorage.removeItem(CONSENT_KEY);
  localStorage.removeItem(DRAFT_KEY);
}

/** Avaliação que está sendo preenchida; `null` apaga. */
export const readDraft = async () => localStorage.getItem(DRAFT_KEY);
export async function writeDraft(content: string | null) {
  if (content === null) localStorage.removeItem(DRAFT_KEY);
  else localStorage.setItem(DRAFT_KEY, content);
}

export const sawWelcome = async () => localStorage.getItem('orbe-boas-vindas') !== null;
export async function keepWelcome() {
  localStorage.setItem('orbe-boas-vindas', '1');
}

/** Se esta conta já viu a apresentação e pode ir direto à primeira avaliação. Some ao trocar de conta. */
/** Refeições encolhidas em Hoje. */
export const readShortMeals = async () => localStorage.getItem('orbe-refeicoes-curtas') !== null;
export async function keepShortMeals(short: boolean) {
  if (short) localStorage.setItem('orbe-refeicoes-curtas', '1');
  else localStorage.removeItem('orbe-refeicoes-curtas');
}

export const sawGuide = async () => localStorage.getItem(GUIDE_KEY) !== null;
export async function keepGuide() {
  localStorage.setItem(GUIDE_KEY, '1');
}

/** Último dia em que a conversa de domingo foi vista. */
export const readTalk = async () => localStorage.getItem('orbe-domingo');
export async function keepTalk(date: string) {
  localStorage.setItem('orbe-domingo', date);
}

export async function readLight() {
  return localStorage.getItem(LIGHT_KEY);
}

export async function writeLight(content: string) {
  localStorage.setItem(LIGHT_KEY, content);
}

export async function readCare() {
  return localStorage.getItem(CARE_KEY);
}

export async function writeCare(content: string) {
  localStorage.setItem(CARE_KEY, content);
}

export async function readPlans() {
  return localStorage.getItem(PLANS_KEY);
}

export async function writePlans(content: string) {
  localStorage.setItem(PLANS_KEY, content);
}

export async function readShopping() {
  return localStorage.getItem(SHOPPING_KEY);
}

export async function writeShopping(content: string) {
  localStorage.setItem(SHOPPING_KEY, content);
}

export async function readLive() {
  return localStorage.getItem(LIVE_KEY);
}

export async function writeLive(content: string | null) {
  if (content === null) localStorage.removeItem(LIVE_KEY);
  else localStorage.setItem(LIVE_KEY, content);
}

export async function pickBackupText() {
  const picked = await DocumentPicker.getDocumentAsync({ type: '*/*' });
  if (picked.canceled) return null;
  const asset = picked.assets[0];
  return asset.file ? asset.file.text() : (await fetch(asset.uri)).text();
}

/** No navegador não sobra arquivo temporário. */
export async function discardCached(_uri: string) {}

/** Aceite do termo de privacidade, para não perguntar de novo sem internet. O registro que vale é o do servidor. */
export const readConsent = async () => localStorage.getItem(CONSENT_KEY);
export async function keepConsent(content: string) {
  localStorage.setItem(CONSENT_KEY, content);
}

/** Conquistas já vistas, para comemorar cada uma só uma vez. */
export const readSeen = async () => localStorage.getItem(SEEN_KEY);
export const keepSeen = async (content: string) => localStorage.setItem(SEEN_KEY, content);
