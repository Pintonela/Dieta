import * as DocumentPicker from 'expo-document-picker';

/** Versão usada apenas na prévia pelo navegador. */
const KEY = 'orbe-snapshot';

export async function readSnapshot() {
  return localStorage.getItem(KEY);
}

export async function writeSnapshot(content: string) {
  localStorage.setItem(KEY, content);
}

export async function deleteSnapshot() {
  localStorage.removeItem(KEY);
}

export async function pickBackupText() {
  const picked = await DocumentPicker.getDocumentAsync({ type: '*/*' });
  if (picked.canceled) return null;
  const asset = picked.assets[0];
  return asset.file ? asset.file.text() : (await fetch(asset.uri)).text();
}
