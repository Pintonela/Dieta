import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import worker from "../src/index.js";

const origin = "https://pintonela.github.io";
const env = {
  ALLOWED_ORIGIN: origin,
  ALLOWED_EMAIL: "owner@example.com",
  HEVY_API_KEY: "mock-secret",
};
const allowedContext = {
  access: { getIdentity: async () => ({ email: "owner@example.com" }) },
};
let originalFetch;

function request(path = "/api/workouts", { method = "GET", headers = {}, query = "" } = {}) {
  return new Request(`https://dieta-hevy-proxy.example.workers.dev${path}${query}`, {
    method,
    headers: { Origin: origin, ...headers },
  });
}

function mockHevy(payload = { workouts: [] }) {
  const calls = [];
  globalThis.fetch = async (input, options) => {
    calls.push({ url: String(input), options });
    return Response.json(payload);
  };
  return calls;
}

afterEach(() => {
  globalThis.fetch = originalFetch;
});

originalFetch = globalThis.fetch;

test("rejects requests when Worker Access is not enabled or authenticated", async () => {
  const calls = mockHevy();
  const response = await worker.fetch(request(), env);
  assert.equal(response.status, 401);
  assert.equal((await response.json()).error, "Cloudflare Access authentication required");
  assert.equal(calls.length, 0);
});

test("rejects authenticated identities outside the one-user allowlist", async () => {
  const calls = mockHevy();
  const otherIdentity = {
    access: { getIdentity: async () => ({ email: "someone-else@example.com" }) },
  };
  const response = await worker.fetch(request(), env, otherIdentity);
  assert.equal(response.status, 403);
  assert.equal(calls.length, 0);
});

test("fails closed when the private allowlist secret is missing", async () => {
  const calls = mockHevy();
  const { ALLOWED_EMAIL: _removed, ...envWithoutAllowlist } = env;
  const response = await worker.fetch(request(), envWithoutAllowlist, allowedContext);
  assert.equal(response.status, 403);
  assert.equal(calls.length, 0);
});

test("allows preflight only from the configured exact origin", async () => {
  const response = await worker.fetch(request("/api/workouts", { method: "OPTIONS" }), env);
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), origin);
  assert.equal(response.headers.get("Access-Control-Allow-Credentials"), "true");

  const rejected = await worker.fetch(new Request(
    "https://dieta-hevy-proxy.example.workers.dev/api/workouts",
    { method: "OPTIONS", headers: { Origin: "https://attacker.example" } },
  ), env);
  assert.equal(rejected.status, 403);
  assert.equal(rejected.headers.get("Access-Control-Allow-Origin"), null);
});

test("rejects invalid page and pageSize without calling the upstream service", async () => {
  const calls = mockHevy();
  for (const query of ["?page=0", "?page=6", "?page=1.5", "?pageSize=21", "?pageSize=-1", "?page=1&page=2"]) {
    const response = await worker.fetch(request("/api/workouts", { query }), env, allowedContext);
    assert.equal(response.status, 400, query);
  }
  assert.equal(calls.length, 0);
});

test("does not call Hevy when the server secret is missing", async () => {
  const calls = mockHevy();
  const response = await worker.fetch(request(), { ...env, HEVY_API_KEY: "" }, allowedContext);
  assert.equal(response.status, 503);
  assert.equal(calls.length, 0);
});

test("rejects API keys containing line breaks without logging the secret", async () => {
  const calls = mockHevy();
  const logs = [];
  const originalError = console.error;
  const invalidKey = "mock-secret\r\nx-header: injected";
  console.error = (...args) => logs.push(args);
  try {
    const response = await worker.fetch(
      request(),
      { ...env, HEVY_API_KEY: invalidKey },
      allowedContext,
    );
    assert.equal(response.status, 502);
    assert.deepEqual(await response.json(), { error: "Hevy service is unavailable" });
    assert.equal(calls.length, 0);
    assert.deepEqual(logs, [["hevy_upstream_preflight_rejected", "invalid_api_key_header"]]);
    const serializedLogs = JSON.stringify(logs);
    assert.equal(serializedLogs.includes(invalidKey), false);
    assert.equal(serializedLogs.includes("x-header"), false);
    assert.equal(serializedLogs.includes("injected"), false);
  } finally {
    console.error = originalError;
  }
});

test("logs upstream HTTP failures without exposing the response body", async () => {
  const logs = [];
  const originalError = console.error;
  console.error = (...args) => logs.push(args);
  globalThis.fetch = async () => new Response("private upstream body", { status: 503 });
  try {
    const response = await worker.fetch(request(), env, allowedContext);
    assert.equal(response.status, 502);
    assert.deepEqual(await response.json(), { error: "Hevy service request failed" });
    assert.deepEqual(logs, [["hevy_upstream_http_error", 503]]);
    assert.equal(JSON.stringify(logs).includes("private upstream body"), false);
    assert.equal(JSON.stringify(logs).includes(env.HEVY_API_KEY), false);
  } finally {
    console.error = originalError;
  }
});

test("does not follow upstream redirects and logs only their status", async () => {
  const logs = [];
  const calls = [];
  const originalError = console.error;
  const redirectLocation = "https://redirect.example/path?token=location-private";
  console.error = (...args) => logs.push(args);
  globalThis.fetch = async (input, options) => {
    calls.push({ url: String(input), options });
    return new Response(null, { status: 307, headers: { Location: redirectLocation } });
  };
  try {
    const response = await worker.fetch(request(), env, allowedContext);
    assert.equal(response.status, 502);
    assert.deepEqual(await response.json(), { error: "Hevy service request failed" });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "https://api.hevyapp.com/v1/workouts?page=1&pageSize=5");
    assert.equal(calls[0].options.redirect, "manual");
    assert.deepEqual(logs, [["hevy_upstream_redirect", 307]]);
    const serializedLogs = JSON.stringify(logs);
    assert.equal(serializedLogs.includes(redirectLocation), false);
    assert.equal(serializedLogs.includes(env.HEVY_API_KEY), false);
  } finally {
    console.error = originalError;
  }
});

test("classifies allowlisted fetch exceptions without exposing exception details", async () => {
  const logs = [];
  const originalError = console.error;
  console.error = (...args) => logs.push(args);
  const errors = [
    new TypeError("private exception detail containing mock-secret", {
      cause: Object.assign(new Error("private cause detail"), { code: "ECONNRESET" }),
    }),
    Object.assign(new Error("private timeout detail"), {
      name: "TimeoutError",
      cause: { code: "PRIVATE_CODE" },
    }),
    Object.assign(new Error("private unknown detail"), {
      name: "customer@example.com",
      cause: { code: "secret-code-should-not-log" },
    }),
  ];
  try {
    for (const error of errors) {
      globalThis.fetch = async () => {
        throw error;
      };
      const response = await worker.fetch(request(), env, allowedContext);
      assert.equal(response.status, 502);
      assert.deepEqual(await response.json(), { error: "Hevy service is unavailable" });
    }
    assert.deepEqual(logs, [
      ["hevy_upstream_fetch_exception", "connection_reset"],
      ["hevy_upstream_fetch_exception", "timeout"],
      ["hevy_upstream_fetch_exception", "other"],
    ]);
    const serializedLogs = JSON.stringify(logs);
    for (const privateValue of [
      "private exception detail",
      "private cause detail",
      "private timeout detail",
      "customer@example.com",
      "PRIVATE_CODE",
      "secret-code-should-not-log",
      env.HEVY_API_KEY,
    ]) {
      assert.equal(serializedLogs.includes(privateValue), false, privateValue);
    }
  } finally {
    console.error = originalError;
  }
});

test("serves an authenticated top-level login navigation without CORS headers", async () => {
  const calls = mockHevy();
  const navigation = new Request("https://dieta-hevy-proxy.example.workers.dev/api/workouts");
  const response = await worker.fetch(navigation, env, allowedContext);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), null);
  assert.equal(calls.length, 1);
});

test("returns only allowlisted workout fields from the fixed Hevy endpoint", async () => {
  const calls = mockHevy({
    workouts: [{
      id: 123,
      title: "<b>Treino</b>",
      start_time: "2026-12-19T13:00:00Z",
      end_time: "2026-12-19T14:00:00Z",
      exercises: [{ title: "Agachamento", sets: [{ weight_kg: 100 }, { weight_kg: 105 }] }],
      private_note: "must not be returned",
    }],
  });
  const response = await worker.fetch(
    request("/api/workouts", { query: "?page=1&pageSize=5" }),
    env,
    allowedContext,
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    workouts: [{
      id: "123",
      startTime: "2026-12-19T13:00:00.000Z",
      title: "<b>Treino</b>",
      durationSeconds: 3600,
      exercises: [{ title: "Agachamento", sets: 2 }],
    }],
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://api.hevyapp.com/v1/workouts?page=1&pageSize=5");
  assert.equal(calls[0].options.headers["api-key"], env.HEVY_API_KEY);
  assert.equal(calls[0].options.redirect, "manual");
});


test("USDA food search requires authenticated access and a private API key", async () => {
  const calls = mockHevy();
  const missingKey = await worker.fetch(
    request("/api/foods/search", { query: "?q=banana" }),
    env,
    allowedContext,
  );
  assert.equal(missingKey.status, 503);
  assert.match((await missingKey.json()).error, /not configured/);
  assert.equal(calls.length, 0);

  const unauthorized = await worker.fetch(
    request("/api/foods/search", { query: "?q=banana" }),
    { ...env, FDC_API_KEY: "private-key" },
  );
  assert.equal(unauthorized.status, 401);
  assert.equal(calls.length, 0);
});

test("USDA food search validates query and returns normalized nutrient values", async () => {
  const calls = [];
  globalThis.fetch = async (input, options) => {
    calls.push({ url: String(input), options });
    return Response.json({ foods: [{
      fdcId: 12345,
      description: "Bananas, raw",
      dataType: "Foundation",
      foodNutrients: [
        { nutrientId: 1008, value: 89 },
        { nutrientId: 1003, value: 1.09 },
        { nutrientId: 1004, value: 0.33 },
        { nutrientId: 1005, value: 22.84 },
        { nutrientId: 1079, value: 2.6 },
      ],
    }, {
      fdcId: 999,
      description: "Incomplete food",
      foodNutrients: [{ nutrientId: 1008, value: 10 }],
    }] });
  };
  const configuredEnv = { ...env, FDC_API_KEY: "private-key" };
  for (const query of ["?q=a", "?q=" + "x".repeat(81), "?q=%0A"]) {
    const invalid = await worker.fetch(request("/api/foods/search", { query }), configuredEnv, allowedContext);
    assert.equal(invalid.status, 400);
  }
  assert.equal(calls.length, 0);

  const response = await worker.fetch(
    request("/api/foods/search", { query: "?q=banana" }),
    configuredEnv,
    allowedContext,
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    foods: [{
      id: "12345",
      name: "Bananas, raw",
      brand: null,
      kcal: 89,
      p: 1.09,
      g: 0.33,
      c: 22.84,
      f: 2.6,
      source: "USDA FoodData Central",
      sourceId: 12345,
      dataType: "Foundation",
    }],
  });
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /^https:\/\/api\.nal\.usda\.gov\/fdc\/v1\/foods\/search\?api_key=/);
  assert.equal(calls[0].options.method, "POST");
  assert.deepEqual(JSON.parse(calls[0].options.body).dataType, ["Foundation", "SR Legacy", "Branded"]);
});
