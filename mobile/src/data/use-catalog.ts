import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef } from 'react';

import { useOrbe } from '@/data/orbe-provider';
import { useSaved } from '@/data/use-saved';
import { withOwn } from '@/domain/own-exercises';

/** Exercícios da pessoa: os criados no Norbi e os que ela já tinha guardado. A lista aberta vem à parte, dentro do app. */
export function useCatalog() {
  const { snapshot, catalog, catalogStatus, loadCatalog } = useOrbe();
  const { exercises: own } = useSaved();
  const load = useRef(loadCatalog);
  useEffect(() => {
    load.current = loadCatalog;
  });
  const cloud = snapshot?.source === 'cloud';
  useFocusEffect(useCallback(() => {
    if (cloud) load.current();
  }, [cloud]));
  const all = useMemo(() => withOwn(catalog, own ?? []), [catalog, own]);
  return { catalog: all, catalogStatus, loadCatalog };
}
