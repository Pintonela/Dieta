const HEVY_API_URL = "https://api.hevyapp.com/v1/workouts";
const MAX_PAGE = 5;
const MAX_PAGE_SIZE = 20;
const MAX_STATE_BYTES = 1800000;
const MAX_STATE_NODES = 100000;
const FETCH_ERROR_NAMES = new Map([
  ["AbortError", "aborted"],
  ["TimeoutError", "timeout"],
  ["TypeError", "network_error"],
]);
const FETCH_ERROR_CODES = new Map([
  ["ECONNRESET", "connection_reset"],
  ["ETIMEDOUT", "connection_timeout"],
  ["ENOTFOUND", "dns_not_found"],
  ["EAI_AGAIN", "dns_temporary_failure"],
  ["ECONNREFUSED", "connection_refused"],
]);

function getProperty(value, key) {
  if ((typeof value !== "object" && typeof value !== "function") || value === null) return undefined;
  try {
    return value[key];
  } catch {
    return undefined;
  }
}

function classifyFetchError(error) {
  const causeCode = getProperty(getProperty(error, "cause"), "code");
  if (typeof causeCode === "string" && FETCH_ERROR_CODES.has(causeCode)) {
    return FETCH_ERROR_CODES.get(causeCode);
  }
  const name = getProperty(error, "name");
  if (typeof name === "string" && FETCH_ERROR_NAMES.has(name)) {
    return FETCH_ERROR_NAMES.get(name);
  }
  return "other";
}

function jsonResponse(body, status, corsHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...corsHeaders,
    },
  });
}

function isConfigured(value) {
  return typeof value === "string" && value.trim() !== "" && !value.includes("YOUR_");
}

function getAllowedOrigin(env) {
  if (!isConfigured(env.ALLOWED_ORIGIN)) return null;
  try {
    const parsed = new URL(env.ALLOWED_ORIGIN);
    if (parsed.protocol !== "https:" || parsed.origin !== env.ALLOWED_ORIGIN) return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

function corsHeaders(origin) {
  if (!origin) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Allow-Methods": "GET, PUT, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "600",
    Vary: "Origin",
  };
}

function parseBoundedInteger(value, fallback, minimum, maximum) {
  if (value === null) return fallback;
  if (!/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < minimum || parsed > maximum) return null;
  return parsed;
}

function hasSingleOrNoParameter(searchParams, name) {
  return searchParams.getAll(name).length <= 1;
}

async function isAuthorized(ctx, env) {
  if (!ctx?.access || typeof ctx.access.getIdentity !== "function" ||
      !isConfigured(env.ALLOWED_EMAIL)) return false;
  try {
    const identity = await ctx.access.getIdentity();
    return typeof identity?.email === "string" &&
      identity.email.trim().toLowerCase() === env.ALLOWED_EMAIL.trim().toLowerCase();
  } catch {
    return false;
  }
}

async function getOwnerId(ctx, env) {
  if (!ctx?.access || typeof ctx.access.getIdentity !== "function" ||
      !isConfigured(env.ALLOWED_EMAIL)) return null;
  try {
    const identity = await ctx.access.getIdentity();
    const email = identity?.email;
    if (typeof email !== "string" ||
        email.trim().toLowerCase() !== env.ALLOWED_EMAIL.trim().toLowerCase()) return null;
    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(email.trim().toLowerCase()),
    );
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  } catch {
    return null;
  }
}

function isValidState(state) {
  if (!state || typeof state !== "object" || Array.isArray(state)) return false;
  let nodeCount = 0;
  function visit(value, depth) {
    nodeCount += 1;
    if (nodeCount > MAX_STATE_NODES || depth > 40) return false;
    if (value === null || typeof value === "string" || typeof value === "boolean") return true;
    if (typeof value === "number") return Number.isFinite(value);
    if (Array.isArray(value)) return value.every((item) => visit(item, depth + 1));
    if (typeof value !== "object") return false;
    return Object.entries(value).every(([key, item]) =>
      key.length <= 256 && visit(item, depth + 1));
  }
  return Object.keys(state).length > 0 && visit(state, 0);
}

async function readJsonBody(request) {
  const contentType = request.headers.get("Content-Type") ?? "";
  if (!/^application\/json(?:\s*;|$)/i.test(contentType)) {
    return { error: "Content-Type must be application/json", status: 415 };
  }
  const contentLength = request.headers.get("Content-Length");
  if (contentLength && /^\d+$/.test(contentLength) && Number(contentLength) > MAX_STATE_BYTES) {
    return { error: "State payload is too large", status: 413 };
  }
  if (!request.body) return { error: "Invalid JSON payload", status: 400 };
  const reader = request.body.getReader();
  const chunks = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > MAX_STATE_BYTES) {
        await reader.cancel();
        return { error: "State payload is too large", status: 413 };
      }
      chunks.push(value);
    }
  } catch {
    return { error: "Invalid JSON payload", status: 400 };
  }
  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return { value: JSON.parse(new TextDecoder().decode(bytes)) };
  } catch {
    return { error: "Invalid JSON payload", status: 400 };
  }
}

async function readStoredState(env, ownerId) {
  const row = await env.DB.prepare(
    "SELECT state_json, version FROM app_state WHERE owner_id = ?1",
  ).bind(ownerId).first();
  if (!row) return { state: null, version: 0 };
  const state = JSON.parse(row.state_json);
  if (!isValidState(state) || !Number.isSafeInteger(row.version) || row.version < 1) {
    throw new Error("Stored app state is invalid");
  }
  return { state, version: row.version };
}

async function handleState(request, env, origin, ctx) {
  const cors = corsHeaders(origin);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (request.method !== "GET" && request.method !== "PUT") {
    return jsonResponse({ error: "Method not allowed" }, 405, cors);
  }
  if (!ctx?.access) {
    return jsonResponse({ error: "Cloudflare Access authentication required" }, 401, cors);
  }
  const ownerId = await getOwnerId(ctx, env);
  if (!ownerId) return jsonResponse({ error: "Forbidden" }, 403, cors);
  if (!env.DB || typeof env.DB.prepare !== "function") {
    return jsonResponse({ error: "Cloudflare D1 is not configured" }, 503, cors);
  }

  try {
    if (request.method === "GET") {
      return jsonResponse(await readStoredState(env, ownerId), 200, cors);
    }

    const parsedBody = await readJsonBody(request);
    if (parsedBody.error) {
      return jsonResponse({ error: parsedBody.error }, parsedBody.status, cors);
    }
    const payload = parsedBody.value;
    if (!payload || typeof payload !== "object" || Array.isArray(payload) ||
        Object.keys(payload).length !== 2 ||
        !Object.hasOwn(payload, "state") ||
        !Object.hasOwn(payload, "version") ||
        !Number.isSafeInteger(payload.version) ||
        payload.version < 0 ||
        payload.version >= Number.MAX_SAFE_INTEGER ||
        !isValidState(payload.state)) {
      return jsonResponse({ error: "Invalid state payload" }, 400, cors);
    }

    const result = await env.DB.prepare(
      `INSERT INTO app_state (owner_id, state_json, version, updated_at)
       SELECT ?1, ?2, ?3 + 1, CURRENT_TIMESTAMP
       WHERE (?3 = 0 AND NOT EXISTS (
         SELECT 1 FROM app_state WHERE owner_id = ?1
       )) OR EXISTS (
         SELECT 1 FROM app_state WHERE owner_id = ?1 AND version = ?3
       )
       ON CONFLICT(owner_id) DO UPDATE SET
         state_json = excluded.state_json,
         version = app_state.version + 1,
         updated_at = CURRENT_TIMESTAMP
       WHERE app_state.version = ?3`,
    ).bind(ownerId, JSON.stringify(payload.state), payload.version).run();
    if (result.meta?.changes === 1) {
      return jsonResponse({ state: payload.state, version: payload.version + 1 }, 200, cors);
    }
    return jsonResponse({
      error: "State version conflict",
      ...await readStoredState(env, ownerId),
    }, 409, cors);
  } catch {
    return jsonResponse({ error: "Cloudflare D1 request failed" }, 503, cors);
  }
}

function firstString(...values) {
  return values.find((value) => typeof value === "string" && value.trim() !== "")?.trim() ?? null;
}

function normalizeWorkout(source) {
  if (!source || typeof source !== "object" || Array.isArray(source)) return null;
  const id = source.id;
  const startTime = firstString(source.start_time, source.startTime);
  const title = firstString(source.title, source.name);
  if ((typeof id !== "string" && typeof id !== "number") || !startTime || !title) return null;
  if (!Number.isFinite(Date.parse(startTime))) return null;

  const endTime = firstString(source.end_time, source.endTime);
  const explicitDuration = source.duration_seconds ?? source.durationSeconds;
  let durationSeconds = Number.isFinite(explicitDuration) ? explicitDuration : null;
  if (
    durationSeconds === null &&
    endTime &&
    Number.isFinite(Date.parse(endTime)) &&
    Date.parse(endTime) >= Date.parse(startTime)
  ) {
    durationSeconds = Math.floor((Date.parse(endTime) - Date.parse(startTime)) / 1000);
  }
  if (durationSeconds !== null && (durationSeconds < 0 || durationSeconds > 86400)) {
    durationSeconds = null;
  }

  const exercises = Array.isArray(source.exercises)
    ? source.exercises.slice(0, 100).flatMap((exercise) => {
        if (!exercise || typeof exercise !== "object" || Array.isArray(exercise)) return [];
        const exerciseTitle = firstString(exercise.title, exercise.name);
        if (!exerciseTitle) return [];
        return [{
          title: exerciseTitle.slice(0, 120),
          sets: Array.isArray(exercise.sets) ? Math.min(exercise.sets.length, 100) : null,
        }];
      })
    : [];

  return {
    id: String(id).slice(0, 200),
    startTime: new Date(startTime).toISOString(),
    title: title.slice(0, 160),
    durationSeconds,
    exercises,
  };
}

function extractWorkouts(payload) {
  if (!payload || typeof payload !== "object" || !Array.isArray(payload.workouts)) return null;
  if (payload.workouts.length > MAX_PAGE_SIZE) return null;
  const workouts = payload.workouts.map(normalizeWorkout);
  if (workouts.some((workout) => workout === null)) {
    if (payload.workouts.length > 0) return null;
  }
  return workouts.filter(Boolean);
}

async function handleWorkouts(request, env, origin, ctx) {
  const cors = corsHeaders(origin);
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: cors });
  }
  if (request.method !== "GET") return jsonResponse({ error: "Method not allowed" }, 405, cors);
  if (!ctx?.access) return jsonResponse({ error: "Cloudflare Access authentication required" }, 401, cors);
  if (!(await isAuthorized(ctx, env))) return jsonResponse({ error: "Forbidden" }, 403, cors);
  if (!isConfigured(env.HEVY_API_KEY)) {
    return jsonResponse({ error: "Hevy integration is not configured" }, 503, cors);
  }
  if (/[\r\n]/.test(env.HEVY_API_KEY)) {
    console.error("hevy_upstream_preflight_rejected", "invalid_api_key_header");
    return jsonResponse({ error: "Hevy service is unavailable" }, 502, cors);
  }

  const url = new URL(request.url);
  if (!hasSingleOrNoParameter(url.searchParams, "page") ||
      !hasSingleOrNoParameter(url.searchParams, "pageSize")) {
    return jsonResponse({ error: "Invalid pagination parameters" }, 400, cors);
  }
  const page = parseBoundedInteger(url.searchParams.get("page"), 1, 1, MAX_PAGE);
  const pageSize = parseBoundedInteger(url.searchParams.get("pageSize"), 5, 1, MAX_PAGE_SIZE);
  if (page === null || pageSize === null) {
    return jsonResponse({ error: "Invalid pagination parameters" }, 400, cors);
  }

  const upstreamUrl = new URL(HEVY_API_URL);
  upstreamUrl.searchParams.set("page", String(page));
  upstreamUrl.searchParams.set("pageSize", String(pageSize));
  let response;
  try {
    response = await fetch(upstreamUrl, {
      headers: { "api-key": env.HEVY_API_KEY, Accept: "application/json" },
      signal: AbortSignal.timeout(10000),
      redirect: "manual",
    });
  } catch (error) {
    console.error("hevy_upstream_fetch_exception", classifyFetchError(error));
    return jsonResponse({ error: "Hevy service is unavailable" }, 502, cors);
  }
  if (response.status >= 300 && response.status < 400) {
    console.error("hevy_upstream_redirect", response.status);
    return jsonResponse({ error: "Hevy service request failed" }, 502, cors);
  }
  if (!response.ok) {
    console.error("hevy_upstream_http_error", response.status);
    return jsonResponse({ error: "Hevy service request failed" }, 502, cors);
  }

  try {
    let payload;
    try {
      const reader = response.body?.getReader();
      if (!reader) throw new Error("Missing response body");
      const chunks = [];
      let totalBytes = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        totalBytes += value.byteLength;
        if (totalBytes > 1024 * 1024) {
          await reader.cancel();
          throw new Error("Response too large");
        }
        chunks.push(value);
      }
      const bytes = new Uint8Array(totalBytes);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
      }
      payload = JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      return jsonResponse({ error: "Hevy service returned an unsupported response" }, 502, cors);
    }
    const workouts = extractWorkouts(payload);
    if (!workouts) {
      return jsonResponse({ error: "Hevy service returned an unsupported response" }, 502, cors);
    }
    return jsonResponse({ workouts }, 200, cors);
  } catch {
    return jsonResponse({ error: "Hevy service is unavailable" }, 502, cors);
  }
}


function normalizeFdcFood(food) {
  if (!food || typeof food !== "object" || !Number.isSafeInteger(food.fdcId)) return null;
  const nutrients = Array.isArray(food.foodNutrients) ? food.foodNutrients : [];
  const get = (number) => {
    const entry = nutrients.find((item) => item.nutrientId === number || item.nutrient?.id === number);
    const value = entry?.value ?? entry?.amount;
    return Number.isFinite(value) && value >= 0 ? value : null;
  };
  const kcal = get(1008);
  const p = get(1003);
  const g = get(1004);
  const c = get(1005);
  const f = get(1079);
  if ([kcal, p, g, c, f].some((value) => value === null)) return null;
  return {
    id: String(food.fdcId),
    name: firstString(food.description, food.lowercaseDescription, food.brandName) || "Alimento USDA",
    brand: firstString(food.brandName, food.brandOwner),
    kcal, p, g, c, f,
    source: "USDA FoodData Central",
    sourceId: food.fdcId,
    dataType: firstString(food.dataType),
  };
}

async function handleFoodSearch(request, env, origin) {
  const cors = corsHeaders(origin);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (request.method !== "GET") return jsonResponse({ error: "Method not allowed" }, 405, cors);
  const url = new URL(request.url);
  if (!hasSingleOrNoParameter(url.searchParams, "q")) {
    return jsonResponse({ error: "Invalid search query" }, 400, cors);
  }
  const query = (url.searchParams.get("q") || "").trim();
  if (query.length < 2 || query.length > 80 || /[\\r\\n\\u0000-\\u001f]/.test(query)) {
    return jsonResponse({ error: "Search query must contain 2 to 80 valid characters" }, 400, cors);
  }
  if (!isConfigured(env.FDC_API_KEY) || /[\\r\\n]/.test(env.FDC_API_KEY)) {
    return jsonResponse({ error: "USDA search is not configured; local food catalog remains available" }, 503, cors);
  }
  let response;
  try {
    response = await fetch("https://api.nal.usda.gov/fdc/v1/foods/search?api_key=" +
      encodeURIComponent(env.FDC_API_KEY), {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ query, pageSize: 10, dataType: ["Foundation", "SR Legacy", "Branded"] }),
      signal: AbortSignal.timeout(10000),
      redirect: "manual",
    });
  } catch (error) {
    console.error("food_catalog_upstream_fetch_exception", classifyFetchError(error));
    return jsonResponse({ error: "Food database is temporarily unavailable" }, 502, cors);
  }
  if (response.status >= 300 && response.status < 400) {
    return jsonResponse({ error: "Food database request failed" }, 502, cors);
  }
  if (!response.ok) {
    console.error("food_catalog_upstream_http_error", response.status);
    return jsonResponse({ error: response.status === 429 ? "USDA request limit reached" : "Food database request failed" },
      response.status === 429 ? 429 : 502, cors);
  }
  try {
    const payload = await response.json();
    const foods = Array.isArray(payload.foods) ? payload.foods.slice(0, 10).map(normalizeFdcFood).filter(Boolean) : [];
    return jsonResponse({ foods }, 200, cors);
  } catch {
    return jsonResponse({ error: "Food database returned an unsupported response" }, 502, cors);
  }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname !== "/api/workouts" && url.pathname !== "/api/state" && url.pathname !== "/api/foods/search") {
      return jsonResponse({ error: "Not found" }, 404);
    }

    const allowedOrigin = getAllowedOrigin(env);
    const requestOrigin = request.headers.get("Origin");
    if (!allowedOrigin || (requestOrigin !== null && requestOrigin !== allowedOrigin)) {
      return jsonResponse({ error: "Origin not allowed" }, 403);
    }
    if (request.method === "OPTIONS" && requestOrigin !== allowedOrigin) {
      return jsonResponse({ error: "Origin not allowed" }, 403);
    }
    if (url.pathname === "/api/state") return handleState(request, env, requestOrigin, ctx);
    if (url.pathname === "/api/foods/search") {
      if (!ctx?.access) return jsonResponse({ error: "Cloudflare Access authentication required" }, 401, corsHeaders(requestOrigin));
      if (!(await isAuthorized(ctx, env))) return jsonResponse({ error: "Forbidden" }, 403, corsHeaders(requestOrigin));
      return handleFoodSearch(request, env, requestOrigin);
    }
    return handleWorkouts(request, env, requestOrigin, ctx);
  },
};

export const __test__ = { extractWorkouts, getAllowedOrigin, parseBoundedInteger };
