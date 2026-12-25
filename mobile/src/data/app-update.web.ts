import { hasNewVersion } from '@/domain/app-version';

/** Compara o app aberto com o que está publicado agora. Sem internet ou sem login, não diz nada. */
export async function checkUpdate(): Promise<boolean | null> {
  try {
    const response = await fetch('/', { credentials: 'same-origin', redirect: 'manual', cache: 'no-store' });
    if (!response.ok) return null;
    return hasNewVersion(Array.from(document.scripts, ({ src }) => src).join('\n'), await response.text());
  } catch {
    return null;
  }
}

/** O treino aberto e as marcações já estão guardados no aparelho: recarregar não perde nada. */
export const applyUpdate = () => window.location.replace('/');
