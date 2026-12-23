import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { handleTrainingApi } from "../src/training-api.js";

const origin = "https://pintonela.github.io";
const env = { ALLOWED_EMAIL: "owner@example.com", HEVY_API_KEY: "mock-secret" };
const allowed = { access: { getIdentity: async () => ({ email: "owner@example.com" }) } };
const helpers = {
  corsHeaders: (value) => value ? { "Access-Control-Allow-Origin": value } : {},
  jsonResponse: (body, status, headers) => Response.json(body, { status, headers }),
  isAuthorized: async (ctx, settings) => {
    if (!ctx?.access || !settings.ALLOWED_EMAIL) return false;
    const identity = await ctx.access.getIdentity();
    return identity?.email?.toLowerCase() === settings.ALLOWED_EMAIL.toLowerCase();
  },
};
let originalFetch;
function request(path, method = "GET", headers = {}) {
  return new Request("https://orbe.example" + path, { method, headers: { Origin: origin, ...headers } });
}
function mock(payload) {
  const calls = [];
  globalThis.fetch = async (input, options) => {
    calls.push({ url: String(input), options });
    return Response.json(payload);
  };
  return calls;
}
afterEach(() => { globalThis.fetch = originalFetch; });
originalFetch = globalThis.fetch;

test("requires Cloudflare Access identity and allowlisted email", async () => {
  const calls = mock({ workouts: [] });
  assert.equal((await handleTrainingApi(request("/api/training/workouts"), env, {}, helpers)).status, 401);
  const other = { access: { getIdentity: async () => ({ email: "other@example.com" }) } };
  assert.equal((await handleTrainingApi(request("/api/training/workouts"), env, other, helpers)).status, 403);
  assert.equal(calls.length, 0);
});

test("rejects malformed pagination before contacting Hevy", async () => {
  const calls = mock({ workouts: [] });
  for (const query of ["?page=0", "?page=1001", "?pageSize=21", "?page=1&page=2"]) {
    const response = await handleTrainingApi(request("/api/training/workouts" + query), env, allowed, helpers);
    assert.equal(response.status, 400, query);
  }
  assert.equal(calls.length, 0);
});

test("returns normalized paginated workouts and calls fixed Hevy endpoint", async () => {
  const calls = mock({ workouts: [{
    id: "w1", title: "Upper A", start_time: "2026-12-20T10:00:00Z",
    exercises: [{ title: "Bench Press", sets: [{ index: 0, weight_kg: 60, reps: 8, rpe: 8 }] }],
  }], page_count: 8 });
  const response = await handleTrainingApi(request("/api/training/workouts?page=2&pageSize=10"), env, allowed, helpers);
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.page, 2);
  assert.equal(result.pageCount, 8);
  assert.equal(result.items[0].exercises[0].sets[0].weightKg, 60);
  assert.equal(calls[0].url, "https://api.hevyapp.com/v1/workouts?page=2&pageSize=10");
  assert.equal(calls[0].options.headers["api-key"], env.HEVY_API_KEY);
});

test("supports exercise catalogue, routines, details and exercise history", async () => {
  let payload = { exercise_templates: [{ id: "e1", title: "Row", primary_muscle_group: "back" }] };
  globalThis.fetch = async () => Response.json(payload);
  let response = await handleTrainingApi(request("/api/training/exercises"), env, allowed, helpers);
  assert.equal((await response.json()).items[0].primaryMuscleGroup, "back");

  payload = { routines: [{ id: "r1", title: "Pull", exercises: [{ title: "Row", sets: [{}] }] }] };
  response = await handleTrainingApi(request("/api/training/routines"), env, allowed, helpers);
  assert.equal((await response.json()).items[0].title, "Pull");

  payload = { workout: { id: "w1", title: "Upper", start_time: "2026-12-20T10:00:00Z" } };
  response = await handleTrainingApi(request("/api/training/workouts/w1"), env, allowed, helpers);
  assert.equal((await response.json()).item.id, "w1");

  payload = { history: [{ date: "2026-12-20", value: 60 }] };
  response = await handleTrainingApi(request("/api/training/exercise-history/e1"), env, allowed, helpers);
  assert.equal((await response.json()).history.length, 1);
});

test("does not leak API secrets or follow redirects", async () => {
  let optionsSeen;
  globalThis.fetch = async (_input, options) => {
    optionsSeen = options;
    return new Response(null, { status: 302, headers: { Location: "https://evil.example" } });
  };
  const response = await handleTrainingApi(request("/api/training/workouts"), env, allowed, helpers);
  assert.equal(response.status, 502);
  assert.equal(optionsSeen.redirect, "manual");
  const noKey = { ...env, HEVY_API_KEY: "bad\r\nheader" };
  const rejected = await handleTrainingApi(request("/api/training/workouts"), noKey, allowed, helpers);
  assert.equal(rejected.status, 503);
});
