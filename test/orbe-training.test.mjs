import test from "node:test";
import assert from "node:assert/strict";
import { formatWorkoutDuration, summarizeWorkout } from "../orbe-training-core.mjs";

test("formats workout duration without inventing missing values", () => {
  assert.equal(formatWorkoutDuration(3660), "1 h 1 min");
  assert.equal(formatWorkoutDuration(null), "Duração não informada");
});

test("summarizes detailed sets and legacy summary counts", () => {
  assert.deepEqual(summarizeWorkout({ exercises: [
    { sets: [{}, {}] }, { sets: 3 }, { sets: null },
  ] }), { exerciseCount: 3, setCount: 5 });
});
