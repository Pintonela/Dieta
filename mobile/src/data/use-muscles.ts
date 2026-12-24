import { useMemo } from 'react';

import { useCatalog } from '@/data/use-catalog';
import { findInLibrary, getLibrary } from '@/data/use-library';
import type { MuscleOf } from '@/domain/light-week';

/** Músculo principal de cada exercício: o que a pessoa guardou, a lista aberta ou o mesmo nome nela. */
export function useMuscles(): MuscleOf {
  const { catalog } = useCatalog();
  return useMemo(() => {
    const known = new Map([...getLibrary(), ...(catalog?.exercises ?? [])].map(({ id, muscle }) => [id, muscle]));
    return ({ templateId, title }) => known.get(templateId ?? '') ?? findInLibrary({ title, equipment: null })?.muscle ?? null;
  }, [catalog]);
}
