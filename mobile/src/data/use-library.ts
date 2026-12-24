import { matchLibrary, readLibrary, type LibraryExercise, type RawLibrary } from '@/domain/exercise-library';

let library: LibraryExercise[] | null = null;
let matcher: ReturnType<typeof matchLibrary> | null = null;

/** A lista vem dentro do app e só é aberta quando uma tela de exercícios precisa dela. */
export function getLibrary() {
  library ??= readLibrary(require('./exercise-library.json') as RawLibrary);
  return library;
}

/** O índice de nomes é montado uma vez só. */
export function findInLibrary(exercise: Parameters<ReturnType<typeof matchLibrary>>[0]) {
  matcher ??= matchLibrary(getLibrary());
  return matcher(exercise);
}
