/** Grupos e ordem das rotinas, como a pessoa arrumou. O lugar fica dentro de cada rotina e vai com ela para a nuvem. */
import type { Routine } from './training.ts';

export const MAX_GROUP_NAME = 40;
/** `title` vazio: rotinas soltas, sempre no alto. */
export type RoutineGroup = { title: string; routines: Routine[] };

const cleanName = (typed: string) => typed.trim().replace(/\s+/g, ' ').slice(0, MAX_GROUP_NAME);
const sameName = (a: string, b: string) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }) === 0;

/** Rotina que ainda não foi arrumada vem antes, da mais nova para a mais antiga. */
export function groupRoutines(routines: Routine[]): RoutineGroup[] {
  const placed = routines.map((routine, index) => ({ routine, at: routine.place?.at ?? index - routines.length })).sort((a, b) => a.at - b.at);
  const groups: RoutineGroup[] = [{ title: '', routines: [] }];
  for (const { routine } of placed) {
    const title = routine.place?.group ?? '';
    const group = groups.find((entry) => entry.title === title);
    if (group) group.routines.push(routine);
    else groups.push({ title, routines: [routine] });
  }
  return groups;
}

/** Só a rotina que mudou de lugar ganha um conteúdo novo: as outras não precisam subir de novo. */
const arrange = (groups: RoutineGroup[]): Routine[] => groups.flatMap(({ title, routines }) => routines.map((routine) => ({ title, routine })))
  .map(({ title, routine }, at) => (routine.place?.group === title && routine.place.at === at ? routine : { ...routine, place: { group: title, at } }));

const moved = <T>(list: T[], from: number, to: number) => {
  const next = [...list];
  next.splice(Math.min(list.length - 1, Math.max(0, to)), 0, ...next.splice(from, 1));
  return next;
};
/** Muda a posição dentro do próprio grupo. */
export function moveRoutine(routines: Routine[], id: string, by: number): Routine[] {
  return arrange(groupRoutines(routines).map((group) => {
    const from = group.routines.findIndex((routine) => routine.id === id);
    return from < 0 ? group : { ...group, routines: moved(group.routines, from, from + by) };
  }));
}
export function moveGroup(routines: Routine[], title: string, by: 1 | -1): Routine[] {
  const [loose, ...groups] = groupRoutines(routines);
  const from = groups.findIndex((group) => group.title === title);
  return from < 0 ? routines : arrange([loose, ...moved(groups, from, from + by)]);
}
/** Junta as escolhidas em um grupo novo ou no que já tem esse nome. Nome vazio: ficam soltas. */
export function putInGroup(routines: Routine[], ids: string[], typed: string): Routine[] {
  const groups = groupRoutines(routines);
  const name = cleanName(typed);
  const title = name && (groups.find((group) => group.title && sameName(group.title, name))?.title ?? name);
  const chosen = groups.flatMap((group) => group.routines).filter(({ id }) => ids.includes(id));
  const rest = groups.map((group) => ({ ...group, routines: group.routines.filter(({ id }) => !ids.includes(id)) }));
  if (!rest.some((group) => group.title === title)) rest.push({ title, routines: [] });
  return arrange(rest.map((group) => (group.title === title ? { ...group, routines: [...group.routines, ...chosen] } : group)));
}
/** Um nome que já existe junta os dois grupos. */
export function renameGroup(routines: Routine[], title: string, typed: string): Routine[] {
  const name = cleanName(typed);
  if (!name) throw new Error('Dê um nome para o grupo.');
  const groups = groupRoutines(routines);
  const other = groups.find((group) => group.title && group.title !== title && sameName(group.title, name));
  if (other) return putInGroup(routines, groups.find((group) => group.title === title)?.routines.map(({ id }) => id) ?? [], other.title);
  return arrange(groups.map((group) => (group.title === title ? { ...group, title: name } : group)));
}

export function readPlace(raw: unknown): Routine['place'] {
  const place = raw as { group?: unknown; at?: unknown } | null | undefined;
  return place && typeof place === 'object' && typeof place.group === 'string' && Number.isInteger(place.at) ? { group: cleanName(place.group), at: place.at as number } : undefined;
}
