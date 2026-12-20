const HEVY_API_URL = "https://api.hevyapp.com/v1/workouts";
const MAX_PAGE = 5;
const MAX_PAGE_SIZE = 20;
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
    "Access-Control-Allow-Methods": "GET, OPTIONS",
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
      identity.email.toLowerCase() === env.ALLOWED_EMAIL.toLowerCase();
  } catch {
    return false;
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

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname !== "/api/workouts") {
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
    return handleWorkouts(request, env, requestOrigin, ctx);
  },
};

export const __test__ = { extractWorkouts, getAllowedOrigin, parseBoundedInteger };
