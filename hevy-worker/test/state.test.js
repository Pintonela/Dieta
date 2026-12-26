import assert from "node:assert/strict";
import { test } from "node:test";
import worker from "../src/index.js";

const origin = "https://pintonela.github.io";
const ownerEmail = "owner@example.com";
const otherEmail = "other@example.com";
const initialState = { mealsByDay: { seg: [] }, checks: { "synthetic-check": true } };

class MemoryD1 {
  rows = new Map();

  prepare(query) {
    return {
      bind: (...values) => ({
        first: async () => {
          assert.match(query, /^SELECT state_json, version FROM app_state/);
          const row = this.rows.get(values[0]);
          return row ? { ...row } : null;
        },
        run: async () => {
          assert.match(query, /^INSERT INTO app_state/);
          const [ownerId, stateJson, expectedVersion] = values;
          const current = this.rows.get(ownerId);
          if ((!current && expectedVersion === 0) ||
              (current && current.version === expectedVersion)) {
            const version = expectedVersion + 1;
            this.rows.set(ownerId, { state_json: stateJson, version });
            return { meta: { changes: 1 } };
          }
          return { meta: { changes: 0 } };
        },
      }),
    };
  }
}

function request(method = "GET", body, headers = {}) {
  return new Request("https://dieta-hevy-proxy.example.workers.dev/api/state", {
    method,
    headers: { Origin: origin, ...headers },
    body,
  });
}

function context(email = ownerEmail) {
  return { access: { getIdentity: async () => ({ email }) } };
}

function environment(email = ownerEmail, DB = new MemoryD1()) {
  return { ALLOWED_ORIGIN: origin, ALLOWED_EMAIL: email, DB };
}

test("protects the state endpoint with Cloudflare Access and the private allowlist", async () => {
  const DB = new MemoryD1();
  const env = environment(ownerEmail, DB);
  assert.equal((await worker.fetch(request(), env)).status, 401);
  assert.equal((await worker.fetch(request(), env, context(otherEmail))).status, 403);
  assert.equal(DB.rows.size, 0);
});

test("round-trips synthetic state without accepting a client-supplied owner", async () => {
  const DB = new MemoryD1();
  const env = environment(ownerEmail, DB);
  const firstRead = await worker.fetch(request(), env, context());
  assert.deepEqual(await firstRead.json(), { state: null, version: 0 });

  const invalidOwner = await worker.fetch(request("PUT", JSON.stringify({
    state: initialState,
    version: 0,
    owner_id: "another-user",
  }), { "Content-Type": "application/json" }), env, context());
  assert.equal(invalidOwner.status, 400);

  const write = await worker.fetch(request("PUT", JSON.stringify({
    state: initialState,
    version: 0,
  }), { "Content-Type": "application/json" }), env, context());
  assert.equal(write.status, 200);
  assert.deepEqual(await write.json(), { state: initialState, version: 1 });

  const read = await worker.fetch(request(), env, context());
  assert.deepEqual(await read.json(), { state: initialState, version: 1 });
  const [storedOwnerId] = DB.rows.keys();
  assert.match(storedOwnerId, /^[a-f0-9]{64}$/);

  const otherOwnerRead = await worker.fetch(
    request(),
    environment(otherEmail, DB),
    context(otherEmail),
  );
  assert.deepEqual(await otherOwnerRead.json(), { state: null, version: 0 });
});

test("returns the current state and version when an optimistic write conflicts", async () => {
  const env = environment();
  const writeBody = (state, version) => JSON.stringify({ state, version });
  const headers = { "Content-Type": "application/json" };
  await worker.fetch(request("PUT", writeBody(initialState, 0), headers), env, context());

  const response = await worker.fetch(
    request("PUT", writeBody({ mealsByDay: { seg: ["newer"] } }, 0), headers),
    env,
    context(),
  );
  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), {
    error: "State version conflict",
    state: initialState,
    version: 1,
  });
});

test("rejects malformed, unsupported, and structurally invalid payloads", async () => {
  const env = environment();
  const responses = [
    await worker.fetch(request("PUT", "{}", {}), env, context()),
    await worker.fetch(request("PUT", "{", { "Content-Type": "application/json" }), env, context()),
    await worker.fetch(request("PUT", JSON.stringify({ state: [], version: 0 }), {
      "Content-Type": "application/json",
    }), env, context()),
    await worker.fetch(request("PUT", JSON.stringify({ state: initialState, version: -1 }), {
      "Content-Type": "application/json",
    }), env, context()),
    await worker.fetch(request("PUT", JSON.stringify({
      state: { oversizedFixture: "x".repeat(1800000) },
      version: 0,
    }), { "Content-Type": "application/json" }), env, context()),
  ];
  assert.deepEqual(responses.map((response) => response.status), [415, 400, 400, 400, 413]);
});

test("allows only the configured origin for state preflight", async () => {
  const preflight = await worker.fetch(new Request(
    "https://dieta-hevy-proxy.example.workers.dev/api/state",
    { method: "OPTIONS", headers: { Origin: origin } },
  ), environment(), context());
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("Access-Control-Allow-Methods"), "GET, PUT, POST, OPTIONS");

  const rejected = await worker.fetch(new Request(
    "https://dieta-hevy-proxy.example.workers.dev/api/state",
    { method: "OPTIONS", headers: { Origin: "https://attacker.example" } },
  ), environment(), context());
  assert.equal(rejected.status, 403);
});

test("accepts the own domain as its own origin, never the old address from it", async () => {
  const env = environment();
  const put = (originHeader) => worker.fetch(new Request("https://appnorbi.com.br/api/state", {
    method: "PUT", headers: { "Content-Type": "application/json", Origin: originHeader }, body: JSON.stringify({ state: initialState, version: 0 }),
  }), env, context());
  assert.equal((await put("https://dieta-hevy-proxy.example.workers.dev")).status, 403);
  assert.equal((await put("https://www.appnorbi.com.br")).status, 403);
  assert.equal((await put("https://appnorbi.com.br")).status, 200);
});

test("accepts same-origin state writes from the mobile app and still rejects other origins", async () => {
  const env = environment();
  const self = "https://dieta-hevy-proxy.example.workers.dev";
  const body = JSON.stringify({ state: initialState, version: 0 });
  const put = (originHeader, email) => worker.fetch(
    request("PUT", body, { "Content-Type": "application/json", Origin: originHeader }), env,
    email === null ? undefined : context(email));
  assert.equal((await put("https://attacker.example")).status, 403);
  assert.equal((await put(`${self}.attacker.example`)).status, 403);
  assert.equal((await put("null")).status, 403);
  assert.equal((await put(self, null)).status, 401);
  assert.equal((await put(self, otherEmail)).status, 403);
  assert.equal(env.DB.rows.size, 0);
  assert.equal((await put(self)).status, 200);
  const workouts = await worker.fetch(new Request(`${self}/api/workouts`, { headers: { Origin: self } }), env, context());
  assert.equal(workouts.status, 403);
});

test("refuses a request that names another account", async () => {
  const env = environment();
  const { account } = await (await worker.fetch(new Request("https://dieta-hevy-proxy.example.workers.dev/api/state"), env, context())).json();
  const ask = (claimed) => worker.fetch(new Request("https://dieta-hevy-proxy.example.workers.dev/api/state", { headers: { "X-Norbi-Account": claimed } }), env, context());
  assert.equal((await ask(account)).status, 200);
  assert.equal((await ask("0000000000000000")).status, 401);
});
