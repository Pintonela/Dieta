import { withAccess } from "./access.js";
import { handleHelp, HELP_ROUTES } from "./help.js";
import { handlePush, PUSH_ROUTES, sendDue } from "./push.js";
import { handleHistory, HISTORY_ROUTES, keepPrevious } from "./history.js";
import { handleNutri, NUTRI_ROUTES } from "./nutri.js";
import { handlePhotos, PHOTO_ROUTES } from "./photos.js";
import { handlePrivacy, hasConsent, PRIVACY_ROUTES } from "./privacy.js";
import { handleTraining, TRAINING_ROUTES } from "./training.js";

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
    "Access-Control-Allow-Methods": "GET, PUT, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Requested-With",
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

const normalizeEmail = (value) => (typeof value === "string" ? value.trim().toLowerCase() : "");
const MAX_TESTERS = 20;
const testersOf = (env) => (typeof env.ALLOWED_TESTERS === "string" ? env.ALLOWED_TESTERS.split(/[\s,;]+/).map(normalizeEmail).filter(Boolean) : []);
const accountId = async (email) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(email))), (byte) => byte.toString(16).padStart(2, "0")).join("");
/** Contas que ainda têm acesso: quem saiu da lista para de receber avisos. */
async function allowedIds(env) {
  const testers = testersOf(env);
  return new Set(await Promise.all([normalizeEmail(env.ALLOWED_EMAIL), ...(testers.length > MAX_TESTERS ? [] : testers)].filter(Boolean).map(accountId)));
}

/**
 * Quem está na sessão do Access. `owner` é o dono do app (ALLOWED_EMAIL), o único que alcança a chave do Hevy e o Google Drive.
 * As outras contas vêm do secret ALLOWED_TESTERS, com e-mails separados por vírgula. Cada uma só vê o que é dela.
 */
async function getAccount(ctx, env) {
  if (typeof ctx?.access?.getIdentity !== "function" || !isConfigured(env.ALLOWED_EMAIL)) return null;
  try {
    const email = normalizeEmail((await ctx.access.getIdentity())?.email);
    if (!email.includes("@")) return null;
    const owner = email === normalizeEmail(env.ALLOWED_EMAIL);
    const testers = testersOf(env);
    // Lista maior que o combinado é engano de configuração: ninguém além do dono entra.
    if (!owner && (testers.length > MAX_TESTERS || !testers.includes(email))) return null;
    return { id: await accountId(email), owner };
  } catch {
    return null;
  }
}

const isAuthorized = async (ctx, env) => (await getAccount(ctx, env))?.owner === true;
const getOwnerId = async (ctx, env) => (await getAccount(ctx, env))?.id ?? null;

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
  const account = await getAccount(ctx, env);
  if (!account) return jsonResponse({ error: "Forbidden" }, 403, cors);
  const ownerId = account.id;
  // O app usa o código da conta para nunca misturar os dados guardados no aparelho. O site não precisa dele.
  const forApp = origin === getAllowedOrigin(env) ? {} : { account: ownerId.slice(0, 16), hevy: account.owner };
  if (!env.DB || typeof env.DB.prepare !== "function") {
    return jsonResponse({ error: "Cloudflare D1 is not configured" }, 503, cors);
  }

  try {
    if (request.method === "GET") {
      return jsonResponse({ ...await readStoredState(env, ownerId), ...forApp }, 200, cors);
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

    await keepPrevious(env.DB, ownerId, payload.version);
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
      ...forApp,
    }, 409, cors);
  } catch (cause) {
    console.error("database_failed", new URL(request.url).pathname, cause?.name);
    return jsonResponse({ error: "Cloudflare D1 request failed" }, 503, cors);
  }
}

function firstString(...values) {
  return values.find((value) => typeof value === "string" && value.trim() !== "")?.trim() ?? null;
}

const SET_TYPES = new Set(["normal", "warmup", "dropset", "failure"]);

function boundedNumber(value, max) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= max ? value : null;
}

// Ausente continua null: não é zero.
function normalizeSet(set) {
  return {
    type: SET_TYPES.has(getProperty(set, "type")) ? set.type : null,
    weightKg: boundedNumber(getProperty(set, "weight_kg"), 5000),
    reps: boundedNumber(getProperty(set, "reps"), 100000),
    distanceMeters: boundedNumber(getProperty(set, "distance_meters"), 1000000),
    durationSeconds: boundedNumber(getProperty(set, "duration_seconds"), 86400),
    rpe: boundedNumber(getProperty(set, "rpe"), 10),
  };
}

// Lista com um exercício, ou vazia quando ele não tem nome.
function normalizeExercise(exercise) {
  if (!exercise || typeof exercise !== "object" || Array.isArray(exercise)) return [];
  const exerciseTitle = firstString(exercise.title, exercise.name);
  if (!exerciseTitle) return [];
  return [{
    title: exerciseTitle.slice(0, 120),
    sets: Array.isArray(exercise.sets) ? Math.min(exercise.sets.length, 100) : null,
    setDetails: Array.isArray(exercise.sets) ? exercise.sets.slice(0, 100).map(normalizeSet) : null,
  }];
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
    ? source.exercises.slice(0, 100).flatMap(normalizeExercise)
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


const MAX_DRIVE_PDF_BYTES = 25 * 1024 * 1024;
const MAX_INDEX_CHUNKS = 40;
// O banco é um só para todas as contas: uma biblioteca enorme não pode ocupar o espaço dos outros.
const MAX_LIBRARY_DOCUMENTS = 40;
const MAX_LIBRARY_CHUNKS = 40000;
const MAX_INDEX_CHUNK_CHARS = 2000;

function getBearerToken(request) {
  const value = request.headers.get("Authorization") || "";
  const match = /^Bearer ([A-Za-z0-9._~+/=-]{20,4096})$/.exec(value);
  return match ? match[1] : null;
}

async function googleDriveFetch(url, token, accept = "application/json") {
  return fetch(url, {
    headers: { Authorization: "Bearer " + token, Accept: accept },
    signal: AbortSignal.timeout(20000),
  });
}

async function handleDriveConfig(request, env, origin, ctx) {
  const cors = corsHeaders(origin);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (request.method !== "GET") return jsonResponse({ error: "Method not allowed" }, 405, cors);
  if (!(await isAuthorized(ctx, env))) return jsonResponse({ error: "Forbidden" }, 403, cors);
  if (!isConfigured(env.GOOGLE_CLIENT_ID) || !isConfigured(env.GOOGLE_CLIENT_SECRET)) return jsonResponse({ error: "Google Drive OAuth is not configured" }, 503, cors);
  return jsonResponse({ clientId: env.GOOGLE_CLIENT_ID }, 200, cors);
}

async function handleDriveOAuthExchange(request, env, origin, ctx) {
  const cors = corsHeaders(origin);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (request.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405, cors);
  if (!(await isAuthorized(ctx, env))) return jsonResponse({ error: "Forbidden" }, 403, cors);
  if (!isConfigured(env.GOOGLE_CLIENT_ID) || !isConfigured(env.GOOGLE_CLIENT_SECRET)) {
    return jsonResponse({ error: "Google OAuth client credentials are not configured" }, 503, cors);
  }
  if (request.headers.get("X-Requested-With") !== "XmlHttpRequest") {
    return jsonResponse({ error: "Invalid OAuth popup request" }, 400, cors);
  }
  const parsed = await readJsonBody(request);
  if (parsed.error) return jsonResponse({ error: parsed.error }, parsed.status, cors);
  const code = parsed.value?.code;
  if (typeof code !== "string" || code.length < 10 || code.length > 4096 || /[\r\n]/.test(code)) {
    return jsonResponse({ error: "Invalid Google authorization code" }, 400, cors);
  }
  try {
    const body = new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: origin,
      grant_type: "authorization_code",
    });
    const response = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body,
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) {
      console.error("google_oauth_exchange_failed", response.status);
      return jsonResponse({ error: "Google could not complete authorization. Please connect again." }, 401, cors);
    }
    const payload = await response.json();
    if (!payload || typeof payload.access_token !== "string" ||
        !/^[A-Za-z0-9._~+/=-]{20,4096}$/.test(payload.access_token) ||
        !Number.isFinite(payload.expires_in) || payload.expires_in < 1 || payload.expires_in > 7200) {
      return jsonResponse({ error: "Google returned an unsupported authorization response" }, 502, cors);
    }
    return jsonResponse({
      accessToken: payload.access_token,
      expiresIn: payload.expires_in,
      tokenType: payload.token_type === "Bearer" ? "Bearer" : null,
    }, 200, cors);
  } catch {
    return jsonResponse({ error: "Google authorization service is unavailable" }, 502, cors);
  }
}

async function handleDriveFiles(request, env, origin, ctx) {
  const cors = corsHeaders(origin);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (request.method !== "GET") return jsonResponse({ error: "Method not allowed" }, 405, cors);
  if (!(await isAuthorized(ctx, env))) return jsonResponse({ error: "Forbidden" }, 403, cors);
  const token = getBearerToken(request);
  if (!token) return jsonResponse({ error: "Google authorization required" }, 401, cors);
  const url = new URL(request.url);
  const folderId = url.searchParams.get("folderId") || "";
  if (!/^[A-Za-z0-9_-]{10,200}$/.test(folderId) || !hasSingleOrNoParameter(url.searchParams, "folderId")) {
    return jsonResponse({ error: "Invalid Google Drive folder ID" }, 400, cors);
  }
  const pageToken = url.searchParams.get("pageToken");
  if (pageToken && (pageToken.length > 2048 || /[\r\n]/.test(pageToken))) return jsonResponse({ error: "Invalid page token" }, 400, cors);
  const driveUrl = new URL("https://www.googleapis.com/drive/v3/files");
  driveUrl.searchParams.set("q", "'" + folderId + "' in parents and trashed = false and mimeType = 'application/pdf'");
  driveUrl.searchParams.set("pageSize", "100");
  driveUrl.searchParams.set("orderBy", "name");
  driveUrl.searchParams.set("fields", "nextPageToken,files(id,name,mimeType,size,modifiedTime,webViewLink)");
  if (pageToken) driveUrl.searchParams.set("pageToken", pageToken);
  try {
    const response = await googleDriveFetch(driveUrl, token);
    if (!response.ok) {
      console.error("google_drive_list_failed", response.status);
      return jsonResponse({ error: response.status === 401 || response.status === 403
        ? "Google authorization expired or does not include Drive read access"
        : "Google Drive could not list this folder" }, response.status === 401 ? 401 : 502, cors);
    }
    const payload = await response.json();
    if (!payload || !Array.isArray(payload.files)) return jsonResponse({ error: "Google Drive returned an unsupported response" }, 502, cors);
    const files = payload.files.filter((file) =>
      file && typeof file.id === "string" && typeof file.name === "string" &&
      file.mimeType === "application/pdf" && Number.isSafeInteger(Number(file.size)) &&
      Number(file.size) >= 0 && Number(file.size) <= MAX_DRIVE_PDF_BYTES
    ).map((file) => ({
      id: file.id, name: file.name.slice(0, 240), mimeType: file.mimeType,
      size: Number(file.size), modifiedTime: typeof file.modifiedTime === "string" ? file.modifiedTime : null,
      webViewLink: typeof file.webViewLink === "string" ? file.webViewLink : null,
    }));
    return jsonResponse({ files, nextPageToken: payload.nextPageToken || null }, 200, cors);
  } catch {
    return jsonResponse({ error: "Google Drive request failed" }, 502, cors);
  }
}

async function handleDriveFile(request, env, origin, ctx, fileId) {
  const cors = corsHeaders(origin);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (request.method !== "GET") return jsonResponse({ error: "Method not allowed" }, 405, cors);
  if (!(await isAuthorized(ctx, env))) return jsonResponse({ error: "Forbidden" }, 403, cors);
  const token = getBearerToken(request);
  if (!token) return jsonResponse({ error: "Google authorization required" }, 401, cors);
  if (!/^[A-Za-z0-9_-]{10,200}$/.test(fileId)) return jsonResponse({ error: "Invalid Google Drive file ID" }, 400, cors);
  try {
    const metaResponse = await googleDriveFetch("https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(fileId) + "?fields=id,mimeType,size", token);
    if (!metaResponse.ok) return jsonResponse({ error: "Google Drive file could not be verified" }, metaResponse.status === 401 ? 401 : 404, cors);
    const metadata = await metaResponse.json();
    if (metadata.id !== fileId || metadata.mimeType !== "application/pdf" ||
        !Number.isSafeInteger(Number(metadata.size)) || Number(metadata.size) < 0 || Number(metadata.size) > MAX_DRIVE_PDF_BYTES) {
      return jsonResponse({ error: "Only PDF files up to 25 MB can be imported" }, 413, cors);
    }
    const response = await googleDriveFetch("https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(fileId) + "?alt=media", token, "application/pdf");
    if (!response.ok || !response.body) return jsonResponse({ error: "Google Drive could not download this PDF" }, 502, cors);
    return new Response(response.body, { status: 200, headers: {
      ...cors, "Content-Type": "application/pdf", "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff", "Content-Disposition": "attachment",
    }});
  } catch {
    return jsonResponse({ error: "Google Drive download failed" }, 502, cors);
  }
}

async function handleDriveIndexed(request, env, origin, ctx) {
  const cors = corsHeaders(origin);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (request.method !== "GET") return jsonResponse({ error: "Method not allowed" }, 405, cors);
  const ownerId = await getOwnerId(ctx, env);
  if (!ownerId) return jsonResponse({ error: "Forbidden" }, 403, cors);
  if (!env.DB || typeof env.DB.prepare !== "function") return jsonResponse({ error: "Cloudflare D1 is not configured" }, 503, cors);
  try {
    const result = await env.DB.prepare("SELECT drive_file_id AS id, name, size_bytes AS size, modified_time AS modifiedTime, indexed_at AS indexedAt FROM orbe_nutri_documents WHERE owner_id = ?1 AND indexed_chunks = expected_chunks ORDER BY name COLLATE NOCASE").bind(ownerId).all();
    return jsonResponse({ documents: result.results || [] }, 200, cors);
  } catch (cause) {
    console.error("database_failed", new URL(request.url).pathname, cause?.name);
    return jsonResponse({ error: "Apply the ORBE Nutri D1 migration before importing documents" }, 503, cors);
  }
}

async function handleDriveIndex(request, env, origin, ctx) {
  const cors = corsHeaders(origin);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (request.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405, cors);
  const ownerId = await getOwnerId(ctx, env);
  if (!ownerId) return jsonResponse({ error: "Forbidden" }, 403, cors);
  if (!env.DB || typeof env.DB.prepare !== "function") return jsonResponse({ error: "Cloudflare D1 is not configured" }, 503, cors);
  const parsed = await readJsonBody(request);
  if (parsed.error) return jsonResponse({ error: parsed.error }, parsed.status, cors);
  const payload = parsed.value;
  const doc = payload && payload.document;
  const chunks = payload && payload.chunks;
  if (!doc || typeof doc !== "object" || Array.isArray(doc) ||
      !/^[A-Za-z0-9_-]{10,200}$/.test(doc.id || "") ||
      typeof doc.name !== "string" || !doc.name.trim() || doc.name.length > 240 ||
      doc.mimeType !== "application/pdf" || !Number.isSafeInteger(doc.size) ||
      doc.size < 0 || doc.size > MAX_DRIVE_PDF_BYTES ||
      (doc.modifiedTime != null && (typeof doc.modifiedTime !== "string" || doc.modifiedTime.length > 64)) ||
      !Array.isArray(chunks) || chunks.length > MAX_INDEX_CHUNKS || (chunks.length === 0 && payload.reset !== true) ||
      chunks.some((chunk) => typeof chunk !== "string" || !chunk.trim() || chunk.length > MAX_INDEX_CHUNK_CHARS) ||
      typeof payload.reset !== "boolean" ||
      !Number.isSafeInteger(payload.startIndex) || payload.startIndex < 0 ||
      !Number.isSafeInteger(payload.expectedChunks) || payload.expectedChunks < (chunks.length === 0 ? 0 : 1) || payload.expectedChunks > 100000 ||
      payload.expectedChunks < payload.startIndex + chunks.length || (payload.reset && payload.startIndex !== 0)) {
    return jsonResponse({ error: "Invalid ORBE Nutri index payload" }, 400, cors);
  }
  try {
    const statements = [];
    if (payload.reset) statements.push(env.DB.prepare("DELETE FROM orbe_nutri_chunks WHERE owner_id = ?1 AND drive_file_id = ?2").bind(ownerId, doc.id));
    if (chunks.length === 0 && payload.reset) {
      statements.push(env.DB.prepare("DELETE FROM orbe_nutri_documents WHERE owner_id = ?1 AND drive_file_id = ?2").bind(ownerId, doc.id));
      await env.DB.batch(statements);
      return jsonResponse({ indexed: 0, reset: true, removed: true }, 200, cors);
    }
    // Um envio abandonado na metade não aparece na lista: depois de um dia, deixa de ocupar vaga.
    const others = await env.DB.prepare("SELECT COUNT(*) AS documents, COALESCE(SUM(expected_chunks), 0) AS chunks FROM orbe_nutri_documents WHERE owner_id = ?1 AND drive_file_id <> ?2 AND (indexed_chunks >= expected_chunks OR indexed_at > datetime('now', '-1 day'))").bind(ownerId, doc.id).first();
    if (Number(others?.documents) >= MAX_LIBRARY_DOCUMENTS || Number(others?.chunks) + payload.expectedChunks > MAX_LIBRARY_CHUNKS) return jsonResponse({ error: "Library is full" }, 409, cors);
    statements.push(env.DB.prepare(
      "INSERT INTO orbe_nutri_documents (owner_id, drive_file_id, name, mime_type, size_bytes, modified_time, expected_chunks, indexed_chunks, indexed_at) VALUES (?1, ?2, ?3, 'application/pdf', ?4, ?5, ?6, 0, CURRENT_TIMESTAMP) ON CONFLICT(owner_id, drive_file_id) DO UPDATE SET name = excluded.name, size_bytes = excluded.size_bytes, modified_time = excluded.modified_time, expected_chunks = excluded.expected_chunks, indexed_at = CURRENT_TIMESTAMP",
    ).bind(ownerId, doc.id, doc.name.trim(), doc.size, doc.modifiedTime || null, payload.expectedChunks));
    for (let i = 0; i < chunks.length; i += 1) {
      statements.push(env.DB.prepare("INSERT OR REPLACE INTO orbe_nutri_chunks (owner_id, drive_file_id, chunk_index, content) VALUES (?1, ?2, ?3, ?4)").bind(ownerId, doc.id, payload.startIndex + i, chunks[i].trim()));
    }
    statements.push(env.DB.prepare("UPDATE orbe_nutri_documents SET indexed_chunks = (SELECT COUNT(*) FROM orbe_nutri_chunks WHERE owner_id = ?1 AND drive_file_id = ?2) WHERE owner_id = ?1 AND drive_file_id = ?2").bind(ownerId, doc.id));
    await env.DB.batch(statements);
    return jsonResponse({ indexed: chunks.length, reset: payload.reset }, 200, cors);
  } catch (cause) {
    console.error("database_failed", new URL(request.url).pathname, cause?.name);
    return jsonResponse({ error: "Could not save the ORBE Nutri index; verify the D1 migration" }, 503, cors);
  }
}

async function handleDriveSearch(request, env, origin, ctx) {
  const cors = corsHeaders(origin);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (request.method !== "GET") return jsonResponse({ error: "Method not allowed" }, 405, cors);
  const ownerId = await getOwnerId(ctx, env);
  if (!ownerId) return jsonResponse({ error: "Forbidden" }, 403, cors);
  if (!env.DB || typeof env.DB.prepare !== "function") return jsonResponse({ error: "Cloudflare D1 is not configured" }, 503, cors);
  const query = (new URL(request.url).searchParams.get("q") || "").trim().slice(0, 160);
  const stopWords = new Set(["para","com","sem","uma","uns","umas","dos","das","que","qual","quais","como","quando","onde","sobre","isso","essa","esse","mais","menos","muito","muita","meu","minha","seu","sua","the","and","for","with","from","this","that","quantidade","quantidades"]);
  const terms = [...new Set(query.toLocaleLowerCase("pt-BR").split(/[^\p{L}\p{N}]+/u)
    .filter((term) => term.length >= 3 && !stopWords.has(term)))].slice(0, 5);
  if (!terms.length) return jsonResponse({ results: [] }, 200, cors);
  try {
    // Prefixos curtos encontram palavras com e sem acentos (ex.: proteina/proteína);
    // o ranking abaixo recupera a precisão depois da busca ampla.
    const patterns = terms.map(term => "%" + term.slice(0, Math.min(term.length, 5)) + "%");
    const conditions = patterns.map(() => "(lower(c.content) LIKE ? OR lower(d.name) LIKE ?)").join(" OR ");
    const searchBindings = patterns.flatMap(pattern => [pattern, pattern]);
    const sqlScore = patterns.map(() => "(CASE WHEN lower(c.content) LIKE ? THEN 1 ELSE 0 END + CASE WHEN lower(d.name) LIKE ? THEN 3 ELSE 0 END)").join(" + ");
    const scoreBindings = patterns.flatMap(pattern => [pattern, pattern]);
    const sql = "SELECT d.name, d.drive_file_id AS documentId, c.chunk_index AS chunkIndex, c.content, (" + sqlScore + ") AS relevance_score FROM orbe_nutri_chunks c JOIN orbe_nutri_documents d ON d.owner_id = c.owner_id AND d.drive_file_id = c.drive_file_id WHERE c.owner_id = ? AND d.indexed_chunks = d.expected_chunks AND (" + conditions + ") ORDER BY relevance_score DESC, d.name COLLATE NOCASE, c.chunk_index LIMIT 80";
    const result = await env.DB.prepare(sql).bind(...scoreBindings, ownerId, ...searchBindings).all();
    const normalize = value => String(value || "").toLocaleLowerCase("pt-BR").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const ranked = (result.results || []).map(item => {
      const title = normalize(item.name);
      const content = normalize(item.content);
      const score = terms.reduce((sum, term) => {
        const stem = normalize(term).slice(0, Math.min(term.length, 5));
        const titleBoost = title.includes(stem) ? 5 : 0;
        const occurrences = content.split(stem).length - 1;
        return sum + titleBoost + Math.min(occurrences, 4) * 2;
      }, 0);
      const coverage = terms.filter(term => content.includes(normalize(term).slice(0, Math.min(term.length, 5))) ||
        title.includes(normalize(term).slice(0, Math.min(term.length, 5)))).length / terms.length;
      return { ...item, score: score * (0.5 + coverage), coverage };
    }).filter(item => item.score >= 2)
      .sort((a,b) => b.score-a.score || b.coverage-a.coverage || String(a.name).localeCompare(String(b.name), "pt-BR"))
      .slice(0, 8)
      .map(({ score, coverage, ...item }) => item);
    return jsonResponse({ results: ranked }, 200, cors);
  } catch (cause) {
    console.error("database_failed", new URL(request.url).pathname, cause?.name);
    return jsonResponse({ error: "Apply the ORBE Nutri D1 migration before searching" }, 503, cors);
  }
}

// O instalador do Android fica no Worker norbi-arquivos; o endereço curto não muda quando sai uma versão nova.
const ANDROID_APP_URL = "https://baixar.appnorbi.com.br/Norbi.apk";

export default {
  /** A cada cinco minutos: manda os lembretes de quem os ligou no iPhone ou no navegador. */
  async scheduled(event, env) {
    await sendDue(env, event.scheduledTime, await allowedIds(env));
  },
  async fetch(request, env, context) {
    const url = new URL(request.url);
    if (url.pathname === "/android" && (request.method === "GET" || request.method === "HEAD")) {
      return new Response(null, { status: 302, headers: { Location: ANDROID_APP_URL, "Cache-Control": "no-store" } });
    }
    const driveRoute = url.pathname === "/api/drive/config" ||
      url.pathname === "/api/drive/oauth/exchange" ||
      url.pathname === "/api/drive/files" || url.pathname === "/api/drive/indexed" ||
      url.pathname === "/api/drive/index" || url.pathname === "/api/drive/search" ||
      /^\/api\/drive\/file\/[A-Za-z0-9_-]{10,200}$/.test(url.pathname);
    const trainingRoute = TRAINING_ROUTES.has(url.pathname);
    const nutriRoute = NUTRI_ROUTES.has(url.pathname);
    const photoRoute = PHOTO_ROUTES.has(url.pathname);
    const privacyRoute = PRIVACY_ROUTES.has(url.pathname);
    const historyRoute = HISTORY_ROUTES.has(url.pathname);
    const helpRoute = HELP_ROUTES.has(url.pathname);
    const pushRoute = PUSH_ROUTES.has(url.pathname);
    if (url.pathname !== "/api/workouts" && url.pathname !== "/api/state" && !driveRoute && !trainingRoute && !nutriRoute && !photoRoute && !privacyRoute && !historyRoute && !helpRoute && !pushRoute) {
      return jsonResponse({ error: "Not found" }, 404);
    }

    const allowedOrigin = getAllowedOrigin(env);
    const requestOrigin = request.headers.get("Origin");
    // O app do celular grava a partir de uma página deste próprio Worker, já autenticada no Access.
    const sameOriginApp = (url.pathname === "/api/state" || url.pathname === "/api/drive/index" || trainingRoute || nutriRoute || photoRoute || privacyRoute || historyRoute || helpRoute || pushRoute) && requestOrigin === url.origin;
    // O site no GitHub Pages só usa estas rotas; as do app aceitam apenas a própria página.
    const siteRoute = url.pathname === "/api/state" || url.pathname === "/api/workouts" || driveRoute;
    if (!allowedOrigin ||
        (requestOrigin !== null && !(siteRoute && requestOrigin === allowedOrigin) && !sameOriginApp)) {
      return jsonResponse({ error: "Origin not allowed" }, 403);
    }
    if (request.method === "OPTIONS" && !(siteRoute && requestOrigin === allowedOrigin)) {
      return jsonResponse({ error: "Origin not allowed" }, 403);
    }
    const ctx = await withAccess(request, env, context);
    // O app diz de que conta é o pedido: uma aba antiga não grava na conta que entrou depois.
    const claimed = request.headers.get("X-Norbi-Account");
    if (claimed) {
      const account = await getAccount(ctx, env);
      if (account && account.id.slice(0, 16) !== claimed) return jsonResponse({ error: "Another account is signed in" }, 401);
    }
    // Sem aceite dos termos (com a declaração de 18 anos), o app não grava nem usa a IA. Ler, aceitar, exportar e apagar continuam livres.
    if (requestOrigin === url.origin && request.method !== "GET" && request.method !== "HEAD" && !privacyRoute && !helpRoute && url.pathname !== "/api/push/remove" && !(await hasConsent(env, await getOwnerId(ctx, env)))) {
      return jsonResponse({ error: "Consent required" }, 403, corsHeaders(requestOrigin));
    }
    if (historyRoute) return handleHistory(request, env, requestOrigin, ctx, { corsHeaders, jsonResponse, getOwnerId, readJsonBody });
    if (pushRoute) return handlePush(request, env, requestOrigin, ctx, { corsHeaders, jsonResponse, getAccount, readJsonBody });
    if (helpRoute) return handleHelp(request, env, requestOrigin, ctx, { corsHeaders, jsonResponse, getAccount, readJsonBody });
    if (privacyRoute) return handlePrivacy(request, env, requestOrigin, ctx, { corsHeaders, jsonResponse, getOwnerId, readJsonBody });
    if (photoRoute) return handlePhotos(request, env, requestOrigin, ctx, { corsHeaders, jsonResponse, getOwnerId, readJsonBody });
    if (nutriRoute) return handleNutri(request, env, requestOrigin, ctx, { corsHeaders, jsonResponse, getOwnerId, readJsonBody });
    if (trainingRoute) {
      return handleTraining(request, env, requestOrigin, ctx, {
        corsHeaders, jsonResponse, getOwnerId, isAuthorized, isConfigured, parseBoundedInteger, readJsonBody, normalizeSet, normalizeExercise, normalizeWorkout,
      });
    }
    if (url.pathname === "/api/state") return handleState(request, env, requestOrigin, ctx);
    if (url.pathname === "/api/drive/config") return handleDriveConfig(request, env, requestOrigin, ctx);
    if (url.pathname === "/api/drive/oauth/exchange") return handleDriveOAuthExchange(request, env, requestOrigin, ctx);
    if (url.pathname === "/api/drive/files") return handleDriveFiles(request, env, requestOrigin, ctx);
    if (url.pathname === "/api/drive/indexed") return handleDriveIndexed(request, env, requestOrigin, ctx);
    if (url.pathname === "/api/drive/index") return handleDriveIndex(request, env, requestOrigin, ctx);
    if (url.pathname === "/api/drive/search") return handleDriveSearch(request, env, requestOrigin, ctx);
    const driveFileMatch = /^\/api\/drive\/file\/([A-Za-z0-9_-]{10,200})$/.exec(url.pathname);
    if (driveFileMatch) return handleDriveFile(request, env, requestOrigin, ctx, driveFileMatch[1]);
    return handleWorkouts(request, env, requestOrigin, ctx);
  },
};

export const __test__ = { extractWorkouts, getAllowedOrigin, parseBoundedInteger };
