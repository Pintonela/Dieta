import type { Measurement } from './orbe-state.ts';

export type Photo = { id: string; date: string; from: 'app' | 'site' };
export type PhotoDay = { date: string; photos: Photo[] };
export const PHOTOS_PER_DAY = 4;

/** Lista de fotos da conta, da mais nova para a mais antiga. Só datas e códigos: a imagem vem depois, uma a uma. */
export function parsePhotos(body: string): Photo[] {
  const raw = JSON.parse(body) as { photos?: unknown };
  if (!Array.isArray(raw.photos)) throw new Error('A nuvem não respondeu como esperado.');
  return raw.photos.filter((entry): entry is Photo => typeof entry?.id === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(entry.date) && (entry.from === 'app' || entry.from === 'site'));
}

export function parseImage(body: string): string | null {
  const { image } = JSON.parse(body) as { image?: unknown };
  return typeof image === 'string' && image.startsWith('data:image/') ? image : null;
}

export function photoDays(photos: Photo[]): PhotoDay[] {
  const days = new Map<string, Photo[]>();
  for (const photo of photos) days.set(photo.date, [...(days.get(photo.date) ?? []), photo]);
  return [...days].map(([date, list]) => ({ date, photos: list })).sort((a, b) => b.date.localeCompare(a.date));
}

/** Começo e agora: a primeira data e a mais recente. Com uma data só, não há o que comparar. */
export function firstAndLast(photos: Photo[]): { before: Photo; after: Photo } | null {
  const days = photoDays(photos);
  if (days.length < 2) return null;
  return { before: days[days.length - 1].photos[0], after: days[0].photos[0] };
}

/** Só a avaliação do mesmo dia da foto: outra data não vale como peso daquela foto. */
export const measuredOn = (measurements: Measurement[], date: string) => measurements.find((entry) => entry.date.slice(0, 10) === date) ?? null;

/** "3 meses", "12 dias": quanto tempo separa as duas fotos. */
export function timeBetween(from: string, to: string) {
  const days = Math.abs(Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000));
  if (days < 60) return `${days} ${days === 1 ? 'dia' : 'dias'}`;
  const months = Math.round(days / 30.44);
  if (months < 24) return `${months} meses`;
  const years = Math.floor(months / 12);
  const rest = months % 12;
  return `${years} anos${rest ? ` e ${rest} ${rest === 1 ? 'mês' : 'meses'}` : ''}`;
}
