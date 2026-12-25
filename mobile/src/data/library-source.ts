import type { RawLibrary } from '@/domain/exercise-library';

/** No celular a lista já está dentro do app. */
export const readSource = (): RawLibrary | null => require('./exercise-library.json') as RawLibrary;
export const loadSource = async () => {};
