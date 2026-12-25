/**
 * Versões anteriores do estado: a primeira gravação de cada dia guarda como estava antes dela.
 * Voltar também guarda a versão atual, então dá para desfazer a volta.
 */
export const HISTORY_ROUTES = new Set(["/api/state/history", "/api/state/restore"]);
export const KEPT_VERSIONS = 10;

const INSERT = `INSERT OR IGNORE INTO state_history (owner_id, version, state_json, saved_on, saved_at)
  SELECT owner_id, version, state_json, ?3, ?4 FROM app_state WHERE owner_id = ?1 AND version = ?2`;
const TRIM = `DELETE FROM state_history WHERE owner_id = ?1 AND version NOT IN (
  SELECT version FROM state_history WHERE owner_id = ?1 ORDER BY version DESC LIMIT ${KEPT_VERSIONS})`;

/** Nunca impede a gravação: sem a tabela ou com falha, a pessoa salva do mesmo jeito. */
export async function keepPrevious(db, ownerId, version, now = new Date()) {
  if (!(version > 0)) return;
  const at = now.toISOString();
  try {
    const { meta } = await db.prepare(`${INSERT} AND NOT EXISTS (SELECT 1 FROM state_history WHERE owner_id = ?1 AND saved_on = ?3)`)
      .bind(ownerId, version, at.slice(0, 10), at).run();
    if (meta?.changes) await db.prepare(TRIM).bind(ownerId).run();
  } catch (cause) {
    console.error("history_failed", cause?.name);
  }
}

export async function handleHistory(request, env, origin, ctx, { corsHeaders, jsonResponse, getOwnerId, readJsonBody }) {
  const cors = { ...corsHeaders(origin), "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
  const reply = (body, status) => jsonResponse(body, status, cors);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  const restores = new URL(request.url).pathname === "/api/state/restore";
  if (request.method !== (restores ? "POST" : "GET")) return reply({ error: "Method not allowed" }, 405);
  if (!origin && !(request.method === "GET" && request.headers.get("Sec-Fetch-Site") === "same-origin")) return reply({ error: "Origin required" }, 403);
  const ownerId = await getOwnerId(ctx, env);
  if (!ownerId) return reply({ error: "Forbidden" }, 403);
  if (!env.DB || typeof env.DB.prepare !== "function") return reply({ error: "Cloudflare D1 is not configured" }, 503);
  let body = null;
  if (restores) {
    const parsed = await readJsonBody(request);
    if (parsed.error) return reply({ error: parsed.error }, parsed.status);
    body = parsed.value;
    if (!Number.isSafeInteger(body?.version) || !Number.isSafeInteger(body?.current) || body.version < 1 || body.current <= body.version) return reply({ error: "Invalid version" }, 400);
  }
  try {
    if (!restores) {
      const { results } = await env.DB.prepare("SELECT version, saved_at FROM state_history WHERE owner_id = ?1 ORDER BY version DESC").bind(ownerId).all();
      const now = await env.DB.prepare("SELECT version FROM app_state WHERE owner_id = ?1").bind(ownerId).first();
      return reply({ current: now?.version ?? 0, versions: results.map((row) => ({ version: row.version, savedAt: row.saved_at })) }, 200);
    }
    const at = new Date().toISOString();
    // Em um lote só: guarda a versão atual, troca pela antiga e limpa as mais velhas.
    const [, changed] = await env.DB.batch([
      env.DB.prepare(`${INSERT} AND EXISTS (SELECT 1 FROM state_history WHERE owner_id = ?1 AND version = ?5)`).bind(ownerId, body.current, at.slice(0, 10), at, body.version),
      env.DB.prepare(`UPDATE app_state SET state_json = (SELECT state_json FROM state_history WHERE owner_id = ?1 AND version = ?2),
        version = version + 1, updated_at = CURRENT_TIMESTAMP
        WHERE owner_id = ?1 AND version = ?3 AND EXISTS (SELECT 1 FROM state_history WHERE owner_id = ?1 AND version = ?2)`).bind(ownerId, body.version, body.current),
      env.DB.prepare(TRIM).bind(ownerId),
    ]);
    if (changed.meta?.changes !== 1) return reply({ error: "State version conflict" }, 409);
    return reply({ version: body.current + 1 }, 200);
  } catch (cause) {
    console.error("history_failed", cause?.name);
    return reply({ error: "Apply the history D1 migration" }, 503);
  }
}
