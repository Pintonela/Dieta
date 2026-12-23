import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeExerciseTemplate,
  normalizeRoutine,
  normalizeWorkout,
} from "../packages/domain/src/hevy.js";

test("normalizes complete workout details without dropping set metrics", () => {
  const workout = normalizeWorkout({
    id: "workout-1",
    title: "Upper A",
    start_time: "2026-12-20T10:00:00Z",
    end_time: "2026-12-20T11:00:00Z",
    exercises: [{
      index: 0,
      exercise_template_id: "bench-1",
      title: "Bench Press",
      rest_seconds: 120,
      sets: [
        { index: 0, type: "normal", weight_kg: 60, reps: 10, rpe: 8 },
        { index: 1, type: "warmup", weight_kg: 30, reps: 12, duration_seconds: 40 },
      ],
    }],
  });
  assert.equal(workout.durationSeconds, 3600);
  assert.equal(workout.exercises[0].restSeconds, 120);
  assert.equal(workout.exercises[0].sets[0].weightKg, 60);
  assert.equal(workout.exercises[0].sets[0].reps, 10);
  assert.equal(workout.exercises[0].sets[0].rpe, 8);
  assert.equal(workout.exercises[0].sets[1].type, "warmup");
  assert.equal(workout.exercises[0].sets[1].durationSeconds, 40);
});

test("does not invent missing load, reps, or rest data", () => {
  const workout = normalizeWorkout({
    id: "w2", title: "Session", start_time: "2026-12-20T10:00:00Z",
    exercises: [{ title: "Plank", sets: [{}] }],
  });
  const set = workout.exercises[0].sets[0];
  assert.equal(set.weightKg, null);
  assert.equal(set.reps, null);
  assert.equal(workout.exercises[0].restSeconds, null);
});

test("rejects malformed workouts and malformed exercise templates", () => {
  assert.equal(normalizeWorkout({ id: "x", title: "No date" }), null);
  assert.equal(normalizeExerciseTemplate({ id: "x" }), null);
});

test("normalizes exercise catalogue and routine rest targets", () => {
  const exercise = normalizeExerciseTemplate({
    id: "tpl-1", title: "Lat Pulldown", type: "weight_reps",
    primary_muscle_group: "lats", equipment: "cable", is_custom: true,
  });
  assert.equal(exercise.primaryMuscleGroup, "lats");
  assert.equal(exercise.isCustom, true);
  const routine = normalizeRoutine({
    id: "r1", title: "Pull day",
    exercises: [{ title: "Row", rest_seconds: 90, sets: [{ weight_kg: 40, reps: 12 }] }],
  });
  assert.equal(routine.exercises[0].restSeconds, 90);
  assert.equal(routine.exercises[0].sets[0].weightKg, 40);
});
