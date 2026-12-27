import { useCallback, useEffect, useRef, useState } from 'react';

import { buildDeletePhotoScript, buildPhotoScript, buildSavePhotoScript, LIST_PHOTOS_SCRIPT } from '@/data/cloud-photos';
import { useOrbe, type TrainingReadResult } from '@/data/orbe-provider';
import { parseImage, parsePhotos, type Photo } from '@/domain/photos';

type Status = 'loading' | 'ready' | 'login' | 'missing' | 'failed';
const UPLOAD_MS = 90_000;

const statusOf = (answer: Exclude<TrainingReadResult, { type: 'loaded' }>): Status =>
  answer.type === 'login' ? 'login' : answer.status === 404 || answer.status === 503 ? 'missing' : 'failed';
const explain = (answer: Exclude<TrainingReadResult, { type: 'loaded' }>) =>
  answer.type === 'login' ? 'Sua sessão terminou. Entre de novo para continuar.'
    : answer.status === 409 ? 'Já existem 4 fotos nesta data, ou a conta chegou ao limite de fotos.'
    : answer.status === 404 || answer.status === 503 ? 'As fotos ainda não foram ligadas no servidor.'
    : 'Não foi possível falar com a nuvem. Confira a internet e tente de novo.';

/** Fotos da conta aberta. As imagens ficam só na memória desta tela. */
export function usePhotos() {
  const { readTraining } = useOrbe();
  const read = useRef(readTraining);
  useEffect(() => { read.current = readTraining; });
  const [status, setStatus] = useState<Status>('loading');
  const [photos, setPhotos] = useState<Photo[]>([]);
  /** `null` = a imagem não abriu. */
  const [images, setImages] = useState<Record<string, string | null>>({});
  const asked = useRef(new Set<string>());

  const refresh = useCallback(async () => {
    const answer = await read.current(LIST_PHOTOS_SCRIPT);
    if (answer.type !== 'loaded') return setStatus(statusOf(answer));
    try {
      setPhotos(parsePhotos(answer.body));
      setStatus('ready');
    } catch {
      setStatus('failed');
    }
  }, []);
  useEffect(() => { void Promise.resolve().then(refresh); }, [refresh]);

  const open = useCallback(async (id: string) => {
    if (asked.current.has(id)) return;
    asked.current.add(id);
    const answer = await read.current(buildPhotoScript(id));
    const image = answer.type === 'loaded' ? parseImage(answer.body) : null;
    // A que falhou pode ser pedida de novo com um toque.
    if (!image) asked.current.delete(id);
    setImages((all) => ({ ...all, [id]: image }));
  }, []);

  /** Envia uma por vez e lança um erro com a explicação; as que já foram ficam salvas. */
  const add = async (date: string, list: string[]) => {
    for (const image of list) {
      const id = `a-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      const answer = await read.current(buildSavePhotoScript({ id, date, image }), UPLOAD_MS);
      if (answer.type !== 'loaded') {
        await refresh();
        throw new Error(explain(answer));
      }
      asked.current.add(id);
      setImages((all) => ({ ...all, [id]: `data:image/jpeg;base64,${image}` }));
    }
    await refresh();
  };

  const remove = async (id: string) => {
    const answer = await read.current(buildDeletePhotoScript(id));
    if (answer.type !== 'loaded') throw new Error(explain(answer));
    setPhotos((all) => all.filter((photo) => photo.id !== id));
  };

  return { status, photos, images, open, add, remove, refresh };
}
