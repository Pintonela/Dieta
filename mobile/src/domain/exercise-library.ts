/** Lista aberta de exercícios (CC BY 4.0): completa o catálogo do Hevy com animação, passo a passo e exercícios que faltam lá. */
import type { CatalogExercise, ExerciseItem } from './training-catalog.ts';

type RawExercise = {
  id: string; name: string; aliases: string[]; category: string; equipment: string[]; primary: string[]; secondary: string[];
  metrics: string[]; steps: string[]; tips: string[]; animated: boolean;
};
export type RawLibrary = { version: string; commit: string; exercises: RawExercise[] };
export type LibraryExercise = CatalogExercise & { gear: string[]; aliases: string[]; steps: string[]; tips: string[]; animation: string | null };

export const LIBRARY_PREFIX = 'aberta:';
export const LIBRARY_CREDIT: { text: string; source: `https://${string}`; license: `https://${string}` } = {
  text: 'Animação e instruções: Open Exercises Dataset, de Laurent Wu, licença CC BY 4.0. Categorias adaptadas pelo Norbi.',
  source: 'https://github.com/laurentwu/open-exercises-dataset',
  license: 'https://creativecommons.org/licenses/by/4.0/',
};

const MUSCLE: Record<string, string> = {
  chest: 'chest', serratus: 'chest', 'front-delts': 'shoulders', 'side-delts': 'shoulders', 'rear-delts': 'shoulders', 'rotator-cuff': 'shoulders',
  lats: 'lats', 'upper-back': 'upper_back', traps: 'traps', 'lower-back': 'lower_back', biceps: 'biceps', triceps: 'triceps', forearms: 'forearms',
  abs: 'abdominals', obliques: 'abdominals', glutes: 'glutes', abductors: 'abductors', adductors: 'adductors', quads: 'quadriceps',
  hamstrings: 'hamstrings', calves: 'calves', neck: 'neck',
};
/** Em ordem: o que dá a carga vem antes do banco ou da barra fixa que só apoiam. */
const GEAR: [string, string[]][] = [
  ['barbell', ['barbell', 'ez-bar', 'trap-bar']], ['dumbbell', ['dumbbell']], ['kettlebell', ['kettlebell']],
  ['machine', ['cable-machine', 'smith-machine', 'machine', 'treadmill', 'stationary-bike', 'rowing-machine', 'elliptical', 'stair-climber', 'ski-erg', 'arm-ergometer']],
  ['plate', ['weight-plate']], ['resistance_band', ['resistance-band']], ['suspension', ['suspension-trainer', 'gymnastic-rings']],
];
const SUPPORT = ['bench', 'adjustable-bench', 'preacher-bench', 'hyperextension-bench', 'pull-up-bar', 'dip-station', 'box'];
const TYPE: Record<string, string> = {
  'weight+reps': 'weight_reps', reps: 'reps_only', duration: 'duration', 'distance+duration': 'distance_duration',
  'weight+distance': 'short_distance_weight', 'weight+duration': 'weight_duration',
};

const equipmentOf = (gear: string[]) => GEAR.find(([, names]) => gear.some((name) => names.includes(name)))?.[0] ?? (gear.every((name) => SUPPORT.includes(name)) ? 'none' : 'other');

export function readLibrary({ commit, exercises }: RawLibrary): LibraryExercise[] {
  return exercises.map((entry) => {
    const muscle = entry.category === 'cardio' ? 'cardio' : MUSCLE[entry.primary[0]] ?? 'other';
    const others = [...entry.primary, ...entry.secondary].map((name) => MUSCLE[name]).filter((name) => name && name !== muscle);
    return {
      id: `${LIBRARY_PREFIX}${entry.id}`, title: entry.name, custom: false, image: null, type: TYPE[entry.metrics.join('+')] ?? null,
      muscle, otherMuscles: [...new Set(others)], equipment: equipmentOf(entry.equipment), gear: entry.equipment, aliases: entry.aliases, steps: entry.steps, tips: entry.tips,
      animation: entry.animated ? `https://raw.githubusercontent.com/laurentwu/open-exercises-dataset/${commit}/media/${entry.id}.webp` : null,
    };
  });
}

/** "Bench Press (Barbell)" e "Barbell Bench Press" dão a mesma chave: valem as palavras, não a ordem. */
const keyOf = (name: string) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
  .split(' ').map((word) => (word.length > 3 && !word.endsWith('ss') ? word.replace(/s$/, '') : word)).sort().join(' ');

/** Nomes comuns do Hevy que a lista aberta chama de outro jeito, conferidos um a um. */
export const SAME_EXERCISE: Record<string, string> = {
  'Butterfly (Pec Deck)': 'pec-deck-fly', 'Rear Delt Reverse Fly (Machine)': 'reverse-pec-deck-fly', 'Face Pull': 'cable-face-pull',
  'Bicep Curl (Barbell)': 'barbell-curl', 'Bicep Curl (Cable)': 'cable-curl', 'EZ Bar Biceps Curl': 'ez-bar-curl', 'Concentration Curl': 'dumbbell-concentration-curl',
  'Triceps Pushdown': 'cable-triceps-pushdown', 'Triceps Rope Pushdown': 'cable-rope-triceps-pushdown', 'Skullcrusher (Barbell)': 'barbell-lying-triceps-extension',
  'Skullcrusher (Dumbbell)': 'dumbbell-lying-triceps-extension', 'Lunge (Dumbbell)': 'dumbbell-forward-lunge', 'T Bar Row': 'machine-t-bar-row',
  'Straight Arm Lat Pulldown (Cable)': 'cable-straight-arm-pulldown', 'Seated Cable Row - V Grip (Cable)': 'cable-seated-row', 'Cable Crunch': 'cable-kneeling-crunch', Treadmill: 'treadmill-running',
};

/** Procura o mesmo exercício na lista aberta: primeiro pelo nome todo, depois sem o equipamento ou por apelido. Na dúvida, não liga. */
export function matchLibrary(library: LibraryExercise[]) {
  const byId = new Map(library.map((entry) => [entry.id, entry]));
  const names = new Map(library.map((entry) => [keyOf(entry.title), entry]));
  const loose = new Map<string, Set<LibraryExercise>>();
  for (const entry of library) for (const name of [entry.title, ...entry.aliases]) loose.set(keyOf(name), (loose.get(keyOf(name)) ?? new Set()).add(entry));
  return ({ title, equipment }: Pick<CatalogExercise, 'title' | 'equipment'>): LibraryExercise | null => {
    const same = names.get(keyOf(title)) ?? byId.get(`${LIBRARY_PREFIX}${SAME_EXERCISE[title] ?? ''}`);
    if (same) return same;
    const [, base = title, gear = null] = title.match(/^(.*?)\s*\(([^)]+)\)\s*$/) ?? [];
    // "(Cable)" só aceita polia e "(Smith Machine)" só o Smith, embora o Hevy chame os dois de máquina.
    const wanted = gear?.toLowerCase().replace(/\s+/g, '-');
    const found = [...new Set([...(loose.get(keyOf(title)) ?? []), ...(loose.get(keyOf(base)) ?? [])])]
      .filter((entry) => entry.equipment === equipment && (!wanted || entry.gear.some((name) => name.startsWith(wanted))));
    return found.length === 1 ? found[0] : null;
  };
}

/** Acrescenta os exercícios que só existem na lista aberta, sem repetir os que já aparecem. */
export function withLibrary(list: ExerciseItem[], library: LibraryExercise[]): ExerciseItem[] {
  const byId = new Map(library.map((entry) => [entry.id, entry]));
  // O histórico só traz o nome: o que já foi feito da lista aberta ganha de volta músculo, tipo e equipamento.
  const items = list.map((item) => { const known = byId.get(item.id); return known ? { ...known, done: item.done } : item; });
  const match = matchLibrary(library);
  const used = new Set(items.map((item) => match(item)?.id));
  return [...items, ...library.filter(({ id }) => !used.has(id)).map((entry) => ({ ...entry, done: null }))];
}
