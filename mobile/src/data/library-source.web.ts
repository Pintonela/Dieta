import type { RawLibrary } from '@/domain/exercise-library';

let data: RawLibrary | null = null;
let failed = false;
let loading: Promise<void> | null = null;

/** Quase 1 MB, baixado à parte para não atrasar a abertura. Uma falha não fica guardada: a próxima vez tenta de novo. */
export function loadSource(): Promise<void> {
  loading ??= import('./exercise-library.json').then((module) => { data = ((module as { default?: unknown }).default ?? module) as RawLibrary; }).catch(() => {
    loading = null;
    failed = true;
    throw new Error('Não foi possível baixar a lista de exercícios. Confira a internet e tente de novo.');
  });
  return loading;
}
/**
 * Lançar a promessa faz o React esperar por ela e desenhar a tela de novo. Só na montagem de uma tela; em um toque, use `loadLibrary` antes.
 * Depois de uma falha devolve null e tenta por trás: sem internet, o treino aberto continua sem a lista.
 */
export function readSource(): RawLibrary | null {
  if (data) return data;
  if (!failed) throw loadSource();
  loadSource().catch(() => {});
  return null;
}
