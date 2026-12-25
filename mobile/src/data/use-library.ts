import { loadSource, readSource } from '@/data/library-source';
import { matchLibrary, readLibrary, type LibraryExercise } from '@/domain/exercise-library';

let library: LibraryExercise[] | null = null;
let matcher: ReturnType<typeof matchLibrary> | null = null;

/** Antes de usar a lista em um toque, fora da montagem da tela. */
export const loadLibrary = loadSource;

/** A lista só é aberta quando uma tela de exercícios precisa dela. */
export function getLibrary() {
  if (library) return library;
  const source = readSource();
  // Sem a lista por enquanto: não guarda o vazio.
  return source ? (library = readLibrary(source)) : [];
}

/** O índice de nomes é montado uma vez só. */
export function findInLibrary(exercise: Parameters<ReturnType<typeof matchLibrary>>[0]) {
  const known = getLibrary();
  if (!library) return matchLibrary(known)(exercise);
  matcher ??= matchLibrary(known);
  return matcher(exercise);
}
