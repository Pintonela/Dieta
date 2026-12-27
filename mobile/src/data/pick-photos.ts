import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { launchCameraAsync, launchImageLibraryAsync, requestCameraPermissionsAsync } from 'expo-image-picker';

import { discardCached } from '@/data/snapshot-storage';

/** Cerca de 240 KB, como no site. Em base64 a imagem cresce um terço. */
const MAX_BASE64 = 320_000;
const TRIES = [{ side: 1280, compress: 0.72 }, { side: 1280, compress: 0.5 }, { side: 1000, compress: 0.5 }, { side: 800, compress: 0.45 }];

/** Letra pequena precisa de mais pontos: print de dieta tenta primeiro um tamanho maior. */
const TEXT_TRIES = [{ side: 2000, compress: 0.7 }, { side: 1800, compress: 0.5 }, { side: 1600, compress: 0.4 }, ...TRIES];

/** Para reconhecer comida basta uma foto menor, que sobe mais rápido. */
const PLATE_TRIES = [{ side: 1024, compress: 0.6 }, ...TRIES.slice(2)];
type Use = 'photo' | 'text' | 'plate';
const triesFor = (use: Use) => (use === 'text' ? TEXT_TRIES : use === 'plate' ? PLATE_TRIES : TRIES);

/** Reduz e refaz a imagem: o arquivo novo não leva o local nem a câmera do original. */
async function shrink(uri: string, width: number, height: number, use: Use) {
  for (const { side, compress } of triesFor(use)) {
    const context = ImageManipulator.manipulate(uri);
    if (Math.max(width, height) > side) context.resize(width >= height ? { width: side } : { height: side });
    const rendered = await context.renderAsync();
    const result = await rendered.saveAsync({ base64: true, compress, format: SaveFormat.JPEG });
    await discardCached(result.uri);
    const base64 = (result.base64 ?? '').replace(/^data:[^,]*,/, '');
    if (base64 && base64.length <= MAX_BASE64) return base64;
  }
  throw new Error('Não deu para reduzir esta foto. Escolha outra.');
}

/** Devolve as imagens prontas para enviar; vazio quando a pessoa desiste. Nada fica guardado no aparelho. */
export async function pickPhotos(source: 'camera' | 'library', room: number, use: Use = 'photo'): Promise<string[]> {
  if (source === 'camera' && !(await requestCameraPermissionsAsync()).granted) throw new Error('Para tirar a foto, permita o uso da câmera nos ajustes do celular.');
  const result = source === 'camera'
    ? await launchCameraAsync({ mediaTypes: ['images'], quality: 1 })
    : await launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, allowsMultipleSelection: room > 1, selectionLimit: room });
  if (result.canceled) return [];
  const images: string[] = [];
  for (const { uri, width, height } of result.assets.slice(0, room)) {
    images.push(await shrink(uri, width, height, use));
    await discardCached(uri);
  }
  return images;
}
