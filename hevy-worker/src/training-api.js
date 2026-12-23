import {
  normalizeExerciseTemplate,
  normalizeRoutine,
  normalizeWorkout,
} from "../../packages/domain/src/hevy.js";

const HEVY_API = "https://api.hevyapp.com/v1";
const MAX_PAGE = 1000;
const MAX_PAGE_SIZE = 20;
const MAX_RESPONSE_BYTES = 1_048_576;
const ID_PATTERN = /^[A-Za-z0-9_-]{1,200}$/;

function listFrom(payload, keys) {
  if (Array.isArray(payload)) return payload;
  for (const key of keys) {
    if (Array.isArray(payload?.[key])) return payload[key];
  }
  return null;
}

function parsePagination(url) {
  if (url.searchParams.getAll("page").length > 1 ||
      url.searchParams.getAll("pageSize").length > 1) return null;
  const pageRaw = url.searchParams.get("page") ?? "1";
  const sizeRaw = url.searchParams.get("pageSize") ?? "20";
  if (!/^\d+$/.test(pageRaw) || !/^\d+$/.test(sizeRaw)) return null;
  const page = Number(pageRaw);
  const pageSize = Number(sizeRaw);
  if (!Number.isSafeInteger(page) || page < 1 || page > MAX_PAGE ||
      !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > MAX_PAGE_SIZE) return null;
  return { page, pageSize };
}

async function readUpstreamJson(response) {
  if (!response.body) throw new Error("Missing upstream response body");
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_RESPONSE_BYTES) {
      await reader.cancel();
      throw new Error("Upstream response too large");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return JSON.parse(new TextDecoder().decode(bytes));
}

async function hevyGet(path, apiKey) {
  let response;
  try {
    response = await fetch(HEVY_API + path, {
      method: "GET",
      headers: { "api-key": apiKey, Accept: "application/json" },
      redirect: "manual",
      signal: AbortSignal.timeout(12_000),
    });
  } catch {
    return { ok: false };
  }
  if (!response.ok || (response.status >= 300 && response.status < 400)) {
    return { ok: false };
  }
  try {
    return { ok: true, payload: await readUpstreamJson(response) };
  } catch {
    return { ok: false };
  }
}

function normalizedList(payload, keys, normalizer) {
  const items = listFrom(payload, keys);
  if (!items || items.length > MAX_PAGE_SIZE) return null;
  const normalized = items.map(normalizer);
  return normalized.some((item) => item === null) ? null : normalized;
}

export async function handleTrainingApi(request, env, ctx, helpers) {
  const { corsHeaders, jsonResponse, isAuthorized } = helpers;
  const origin = request.headers.get("Origin");
  const cors = corsHeaders(origin);

  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (request.method !== "GET") return jsonResponse({ error: "Method not allowed" }, 405, cors);
  if (!ctx?.access) return jsonResponse({ error: "Cloudflare Access authentication required" }, 401, cors);
  if (!(await isAuthorized(ctx, env))) return jsonResponse({ error: "Forbidden" }, 403, cors);
  if (typeof env.HEVY_API_KEY !== "string" || !env.HEVY_API_KEY.trim() ||
      env.HEVY_API_KEY.includes("YOUR_") || /[\r\n]/.test(env.HEVY_API_KEY)) {
    return jsonResponse({ error: "Hevy integration is not configured" }, 503, cors);
  }

  const url = new URL(request.url);
  const pathname = url.pathname;
  let upstreamPath;
  let keys;
  let normalizer;
  let paginated = false;
  let history = false;

  if (pathname === "/api/training/workouts" ||
      pathname === "/api/training/exercises" ||
      pathname === "/api/training/routines") {
    const pagination = parsePagination(url);
    if (!pagination) return jsonResponse({ error: "Invalid pagination parameters" }, 400, cors);
    paginated = true;
    const suffix = pathname.endsWith("/workouts") ? "workouts" :
      pathname.endsWith("/exercises") ? "exercises" : "routines";
    upstreamPath = suffix === "exercises" ? "/exercise_templates" : "/" + suffix;
    keys = suffix === "exercises" ? ["exercise_templates"] : [suffix];
    normalizer = suffix === "exercises" ? normalizeExerciseTemplate :
      suffix === "routines" ? normalizeRoutine : normalizeWorkout;
    upstreamPath += "?page=" + pagination.page + "&pageSize=" + pagination.pageSize;
  } else {
    const workoutMatch = /^\/api\/training\/workouts\/([A-Za-z0-9_-]{1,200})$/.exec(pathname);
    const routineMatch = /^\/api\/training\/routines\/([A-Za-z0-9_-]{1,200})$/.exec(pathname);
    const historyMatch = /^\/api\/training\/exercise-history\/([A-Za-z0-9_-]{1,200})$/.exec(pathname);
    if (workoutMatch) {
      upstreamPath = "/workouts/" + encodeURIComponent(workoutMatch[1]);
      keys = ["workout"];
      normalizer = normalizeWorkout;
    } else if (routineMatch) {
      upstreamPath = "/routines/" + encodeURIComponent(routineMatch[1]);
      keys = ["routine"];
      normalizer = normalizeRoutine;
    } else if (historyMatch) {
      upstreamPath = "/exercise_history/" + encodeURIComponent(historyMatch[1]);
      keys = ["history", "exercise_history"];
      history = true;
    } else {
      return jsonResponse({ error: "Not found" }, 404, cors);
    }
  }

  const upstream = await hevyGet(upstreamPath, env.HEVY_API_KEY);
  if (!upstream.ok) return jsonResponse({ error: "Hevy service request failed" }, 502, cors);

  if (history) {
    const items = listFrom(upstream.payload, keys);
    if (!items) return jsonResponse({ error: "Unsupported Hevy response" }, 502, cors);
    return jsonResponse({ history: items.slice(0, 500) }, 200, cors);
  }

  if (paginated) {
    const pagination = parsePagination(url);
    const items = normalizedList(upstream.payload, keys, normalizer);
    if (!items) return jsonResponse({ error: "Invalid Hevy data" }, 502, cors);
    const pageCount = Number.isSafeInteger(upstream.payload?.page_count) ? upstream.payload.page_count :
      Number.isSafeInteger(upstream.payload?.pageCount) ? upstream.payload.pageCount : null;
    return jsonResponse({
      items,
      page: pagination.page,
      pageSize: pagination.pageSize,
      pageCount,
    }, 200, cors);
  }

  const source = upstream.payload?.[keys[0]] ?? upstream.payload;
  const item = normalizer(source);
  if (!item) return jsonResponse({ error: "Invalid Hevy data" }, 502, cors);
  return jsonResponse({ item }, 200, cors);
}

export const __test__ = { listFrom, parsePagination, normalizedList };
