const FRUIT_PATTERN = /\b(abacate|morangos?|abacaxis?|uvas?|maca|maca[s]?|mamao|peras?|laranjas?|tangerinas?|bananas?|mangas?|melancias?|meloes?|kiwis?|goiabas?|ameixas?|frutas?)\b/;
const VEGETABLE_PATTERN = /\b(legumes?|tomates?|cenouras?|brocolis|couves?|espinafre|abobrinhas?|berinjelas?|pepinos?|pimentoes|folhas|verduras?)\b/;
const BEAN_PATTERN = /\b(feijao|lentilhas?|grao de bico|ervilhas?)\b/;
const UNKNOWN_FOOD_PATTERN = /\b(refeed|refeicao livre|refeicao sem composicao)\b/;

function normalizeFoodText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function getLocalDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getWeekdayId(date = new Date()) {
  return ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'][date.getDay()];
}

export function classifyFood(item) {
  const text = normalizeFoodText(`${item?.name || ''} ${item?.key || ''}`);
  if (!text.trim() || UNKNOWN_FOOD_PATTERN.test(text)) return 'unknown';
  if (BEAN_PATTERN.test(text)) return 'beans';
  if (FRUIT_PATTERN.test(text)) return 'fruit';
  if (VEGETABLE_PATTERN.test(text)) return 'vegetable';
  return 'other';
}

export function calculateNutritionScore({ items = [], isComplete = false } = {}) {
  const foods = Array.isArray(items) ? items : [];
  if (foods.length === 0) {
    return { status: 'no_data', score: null, fruitVegetableGrams: null, beansObserved: null, fruitVarieties: 0 };
  }
  if (!isComplete) {
    return { status: 'incomplete', score: null, fruitVegetableGrams: null, beansObserved: null, fruitVarieties: 0 };
  }

  const classified = foods.map(item => ({ item, group: classifyFood(item) }));
  const unknownCount = classified.filter(entry => entry.group === 'unknown').length;
  const produce = classified.filter(entry => entry.group === 'fruit' || entry.group === 'vegetable');
  const missingProduceGrams = produce.some(({ item }) =>
    item.grams === null || item.grams === undefined || item.grams === '' ||
    !Number.isFinite(Number(item.grams)) || Number(item.grams) < 0
  );
  if (unknownCount || missingProduceGrams) {
    return {
      status: 'unavailable',
      score: null,
      fruitVegetableGrams: null,
      beansObserved: null,
      fruitVarieties: 0,
      unknownCount,
      missingProduceGrams
    };
  }

  const fruitVegetableGrams = produce.reduce((total, { item }) => total + Number(item.grams), 0);
  const beansObserved = classified.some(entry => entry.group === 'beans');
  const fruitVarieties = new Set(
    classified.filter(entry => entry.group === 'fruit').map(({ item }) => normalizeFoodText(item.name))
  ).size;
  const fruitVegetablePoints = Math.round(Math.min(fruitVegetableGrams / 400, 1) * 50);
  const beansPoints = beansObserved ? 50 : 0;

  return {
    status: 'scored',
    score: fruitVegetablePoints + beansPoints,
    fruitVegetableGrams,
    fruitVegetablePoints,
    beansObserved,
    beansPoints,
    fruitVarieties,
    unknownCount: 0,
    missingProduceGrams: false
  };
}

export function calculateTrainingScore(workouts = [], { now = new Date(), isSynced = false } = {}) {
  if (!isSynced) {
    return { status: 'no_data', score: null, trainingDays: 0, sessions: [], durationSeconds: null, exerciseCount: null, setCount: null };
  }

  const windowStart = now.getTime() - 7 * 24 * 60 * 60 * 1000;
  const sessions = (Array.isArray(workouts) ? workouts : []).filter(workout => {
    const time = Date.parse(workout?.startTime || '');
    return Number.isFinite(time) && time >= windowStart && time <= now.getTime();
  });
  const trainingDays = new Set(sessions.map(workout => getLocalDateKey(new Date(workout.startTime)))).size;
  const durations = sessions.map(workout => workout.durationSeconds).filter(Number.isFinite);
  const exerciseLists = sessions.map(workout => workout.exercises).filter(Array.isArray);
  const exercises = exerciseLists.flat();
  const sets = exercises.map(exercise => exercise.sets).filter(Number.isFinite);

  return {
    status: trainingDays >= 2 ? 'meets_reference' : 'insufficient_coverage',
    score: trainingDays >= 2 ? 100 : null,
    trainingDays,
    sessions,
    durationSeconds: durations.length ? durations.reduce((total, seconds) => total + seconds, 0) : null,
    exerciseCount: exerciseLists.length ? exercises.length : null,
    setCount: sets.length ? sets.reduce((total, count) => total + count, 0) : null
  };
}
