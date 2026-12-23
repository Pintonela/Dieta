export function formatWorkoutDate(value) {
  if (!value) return "Data indisponível";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "Data indisponível";
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

export function formatWorkoutDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return "Duração não informada";
  const minutes = Math.floor(seconds / 60);
  return minutes >= 60 ? Math.floor(minutes / 60) + " h " + (minutes % 60) + " min" : minutes + " min";
}

export function summarizeWorkout(workout) {
  const exercises = Array.isArray(workout?.exercises) ? workout.exercises : [];
  return {
    exerciseCount: exercises.length,
    setCount: exercises.reduce((total, exercise) => {
      if (Array.isArray(exercise.sets)) return total + exercise.sets.length;
      return total + (Number.isFinite(exercise.sets) ? exercise.sets : 0);
    }, 0),
  };
}
