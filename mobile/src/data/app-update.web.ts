import { hasNewVersion } from '@/domain/app-version';

export type UpdateState = 'latest' | 'ready' | 'install';

/** No navegador, a versão é sempre a que acabou de abrir. */
export const builtAt = (): Date | null => null;
/** Qual publicação está em uso, para o pedido de ajuda: o código no nome do arquivo de entrada. */
export const buildId = () => /entry-(\w+)\.js/.exec(Array.from(document.scripts, ({ src }) => src).join('\n'))?.[1].slice(0, 12) ?? '';

/** Compara o app aberto com o que está publicado agora. Sem internet ou sem login, não diz nada. */
export async function checkUpdate(): Promise<UpdateState | null> {
  try {
    const response = await fetch('/', { credentials: 'same-origin', redirect: 'manual', cache: 'no-store' });
    if (!response.ok) return null;
    const fresh = hasNewVersion(Array.from(document.scripts, ({ src }) => src).join('\n'), await response.text());
    return fresh === null ? null : fresh ? 'ready' : 'latest';
  } catch {
    return null;
  }
}

/** O treino aberto e as marcações já estão guardados no aparelho: recarregar não perde nada. */
export const applyUpdate = async () => window.location.replace('/');
