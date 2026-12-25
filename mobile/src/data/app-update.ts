import * as Updates from 'expo-updates';

/** `install`: a novidade mexe em peças do celular e só vem com um arquivo novo. */
export type UpdateState = 'latest' | 'ready' | 'install';
const VERSION_URL = 'https://github.com/Pintonela/Dieta/releases/download/norbi-app/versao.json';

/** Sem internet, ou aberto pelo Expo Go, não diz nada. */
export async function checkUpdate(): Promise<UpdateState | null> {
  if (!Updates.isEnabled) return null;
  try {
    if ((await Updates.checkForUpdateAsync()).isAvailable) return 'ready';
  } catch {
    // Pode ser só a área desta versão: a conferência abaixo decide.
  }
  try {
    const response = await fetch(VERSION_URL, { cache: 'no-store' });
    if (!response.ok) return null;
    const { runtime } = (await response.json()) as { runtime?: unknown };
    return Number(runtime) > Number(Updates.runtimeVersion) ? 'install' : 'latest';
  } catch {
    return null;
  }
}

/** Baixa só o que mudou e reinicia. O treino aberto e as marcações já estão guardados no aparelho. */
export async function applyUpdate(): Promise<void> {
  await Updates.fetchUpdateAsync();
  await Updates.reloadAsync();
}
