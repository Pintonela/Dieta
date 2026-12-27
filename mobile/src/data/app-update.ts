import * as Updates from 'expo-updates';

/** `install`: a novidade mexe em peças do celular e só vem com um arquivo novo. */
export type UpdateState = 'latest' | 'ready' | 'install';
const VERSION_URL = 'https://baixar.appnorbi.com.br/versao.json';

/** Quando foi feita a versão em uso: o número só muda com um instalador novo. */
export const builtAt = () => Updates.createdAt;
/** Qual publicação está em uso, para o pedido de ajuda. */
export const buildId = () => Updates.createdAt?.toISOString() ?? '';

/** Sem internet, ou aberto pelo Expo Go, não diz nada. */
export async function checkUpdate(): Promise<UpdateState | null> {
  if (!Updates.isEnabled) return null;
  // A procura pode falhar só porque a área desta versão saiu do ar: a conferência abaixo ainda acha um instalador novo.
  const found = await Updates.checkForUpdateAsync().then(({ isAvailable }) => isAvailable, () => null);
  if (found) return 'ready';
  try {
    const response = await fetch(VERSION_URL, { cache: 'no-store' });
    if (!response.ok) return null;
    const { runtime } = (await response.json()) as { runtime?: unknown };
    return Number(runtime) > Number(Updates.runtimeVersion) ? 'install' : found === null ? null : 'latest';
  } catch {
    return null;
  }
}

/** Baixa só o que mudou e reinicia. O treino aberto e as marcações já estão guardados no aparelho. */
export async function applyUpdate(): Promise<void> {
  await Updates.fetchUpdateAsync();
  await Updates.reloadAsync();
}
