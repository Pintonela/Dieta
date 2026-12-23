const text = (value, max = 500) =>
  typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null;

const finite = (value, min = 0, max = 1_000_000) =>
  typeof value === "number" && Number.isFinite(value) && value >= min && value <= max
    ? value
    : null;

const nullableInteger = (value, min = 0, max = 100_000) =>
  Number.isSafeInteger(value) && value >= min && value <= max ? value : null;

function normalizeSet(source) {
  if (!source || typeof source !== "object" || Array.isArray(source)) return null;
  const repRange = source.rep_range && typeof source.rep_range === "object"
    ? {
        start: nullableInteger(source.rep_range.start, 0, 100_000),
        end: nullableInteger(source.rep_range.end, 0, 100_000),
      }
    : null;
  return {
    index: nullableInteger(source.index, 0, 10_000),
    type: text(source.type, 40),
    weightKg: finite(source.weight_kg, 0, 10_000),
    reps: nullableInteger(source.reps, 0, 100_000),
    repRange,
    distanceMeters: finite(source.distance_meters, 0, 10_000_000),
    durationSeconds: finite(source.duration_seconds, 0, 604_800),
    rpe: finite(source.rpe, 0, 10),
    customMetric: finite(source.custom_metric, 0, 1_000_000),
    notes: text(source.notes, 2_000),
  };
}

function normalizeExercise(source) {
  if (!source || typeof source !== "object" || Array.isArray(source)) return null;
  const title = text(source.title ?? source.name, 160);
  if (!title) return null;
  const sets = Array.isArray(source.sets)
    ? source.sets.slice(0, 100).map(normalizeSet).filter(Boolean)
    : [];
  return {
    index: nullableInteger(source.index, 0, 10_000),
    exerciseTemplateId: text(source.exercise_template_id, 200),
    title,
    notes: text(source.notes, 4_000),
    restSeconds: finite(source.rest_seconds, 0, 86_400),
    supersetId: source.superset_id ?? null,
    sets,
  };
}

function normalizeWorkout(source) {
  if (!source || typeof source !== "object" || Array.isArray(source)) return null;
  const id = text(String(source.id ?? ""), 200);
  const title = text(source.title, 160);
  const startTime = text(source.start_time, 80);
  if (!id || !title || !startTime || !Number.isFinite(Date.parse(startTime))) return null;
  const endTime = text(source.end_time, 80);
  let durationSeconds = finite(source.duration_seconds, 0, 86_400);
  if (durationSeconds === null && endTime && Number.isFinite(Date.parse(endTime)) &&
      Date.parse(endTime) >= Date.parse(startTime)) {
    durationSeconds = Math.floor((Date.parse(endTime) - Date.parse(startTime)) / 1000);
  }
  return {
    id,
    title,
    description: text(source.description, 4_000),
    notes: text(source.notes, 8_000),
    startTime: new Date(startTime).toISOString(),
    endTime: endTime && Number.isFinite(Date.parse(endTime)) ? new Date(endTime).toISOString() : null,
    durationSeconds,
    exercises: Array.isArray(source.exercises)
      ? source.exercises.slice(0, 100).map(normalizeExercise).filter(Boolean)
      : [],
  };
}

function normalizeExerciseTemplate(source) {
  if (!source || typeof source !== "object" || Array.isArray(source)) return null;
  const id = text(String(source.id ?? ""), 200);
  const title = text(source.title, 160);
  if (!id || !title) return null;
  return {
    id,
    title,
    type: text(source.type, 80),
    primaryMuscleGroup: text(source.primary_muscle_group, 100),
    secondaryMuscleGroups: Array.isArray(source.secondary_muscle_groups)
      ? source.secondary_muscle_groups.filter((v) => typeof v === "string").slice(0, 20).map((v) => v.slice(0, 100))
      : [],
    equipment: text(source.equipment, 100),
    isCustom: source.is_custom === true,
  };
}

function normalizeRoutine(source) {
  if (!source || typeof source !== "object" || Array.isArray(source)) return null;
  const id = text(String(source.id ?? ""), 200);
  const title = text(source.title, 160);
  if (!id || !title) return null;
  return {
    id,
    title,
    folderId: source.folder_id ?? null,
    updatedAt: text(source.updated_at, 80),
    exercises: Array.isArray(source.exercises)
      ? source.exercises.slice(0, 100).map(normalizeExercise).filter(Boolean)
      : [],
  };
}

export {
  normalizeExerciseTemplate,
  normalizeRoutine,
  normalizeWorkout,
  normalizeExercise,
  normalizeSet,
};
