/**
 * Direitos sobre os dados: aceite do termo, cópia de tudo e exclusão da conta.
 * A conta vem sempre da sessão. Tabela nova com `owner_id` precisa entrar em TABLES: um teste confere.
 */
export const PRIVACY_ROUTES = new Set(["/api/privacy", "/api/privacy/accept", "/api/privacy/export", "/api/privacy/delete"]);
export const DELETE_WORD = "APAGAR";

/** `columns`: o que entra na cópia. `null` fica de fora dela, mas é apagado junto. A ordem respeita as ligações entre tabelas. */
export const TABLES = [
  ["app_state", "state_json, version, updated_at"],
  ["state_history", null], // Versões anteriores de app_state.
  ["help_messages", "*"],
  // O texto dos PDFs não entra: a pessoa já tem os arquivos originais.
  ["orbe_nutri_chunks", null],
  ["orbe_nutri_documents", "*"],
  ["orbe_nutri_notes", "*"],
  ["orbe_nutri_ai_usage", "*"],
  ["training_workouts", "*"],
  ["training_sync", "*"],
  ["training_exercises", "*"],
  ["training_creations", "*"],
  ["training_saved", null], // Cópia antiga de training_items.
  ["training_items", "*"],
  // A lista vai aqui; o app busca cada imagem em /api/photos/item, para não estourar a memória.
  ["evolution_photos", "photo_id, taken_on, saved_at"],
  ["push_devices", "times_json, zone, saved_at"], // O endereço de aviso é só do aparelho.
  ["privacy_consents", "*"],
];

/** As colunas `*_json` viram dados legíveis, e o código interno da conta não sai. */
function readable({ owner_id: _owner, ...row }) {
  return Object.fromEntries(Object.entries(row).map(([key, value]) => {
    if (!key.endsWith("_json") || typeof value !== "string") return [key, value];
    try {
      return [key.slice(0, -5), JSON.parse(value)];
    } catch {
      return [key, value];
    }
  }));
}

async function exportAll(db, ownerId) {
  const data = {};
  for (const [table, columns] of TABLES) {
    if (columns) data[table] = (await db.prepare(`SELECT ${columns} FROM ${table} WHERE owner_id = ?1`).bind(ownerId).all()).results.map(readable);
  }
  return { app: "Norbi", exportedAt: new Date().toISOString(), data };
}

/** Qualquer versão aceita vale: quem ainda usa um app antigo não perde o acesso. Sem a tabela, ou sem conta, cada rota decide. */
export async function hasConsent(env, ownerId) {
  if (!ownerId || !env.DB || typeof env.DB.prepare !== "function") return true;
  try {
    return Boolean(await env.DB.prepare("SELECT 1 AS ok FROM privacy_consents WHERE owner_id = ?1 LIMIT 1").bind(ownerId).first());
  } catch {
    return true;
  }
}

export async function handlePrivacy(request, env, origin, ctx, { corsHeaders, jsonResponse, getOwnerId, readJsonBody }) {
  const cors = { ...corsHeaders(origin), "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
  const reply = (body, status) => jsonResponse(body, status, cors);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  const { pathname } = new URL(request.url);
  const writes = pathname === "/api/privacy/accept" || pathname === "/api/privacy/delete";
  if (request.method !== (writes ? "POST" : "GET")) return reply({ error: "Method not allowed" }, 405);
  // Mesma regra das fotos: só páginas conhecidas, provadas por Origin ou Sec-Fetch-Site.
  if (!origin && !(request.method === "GET" && request.headers.get("Sec-Fetch-Site") === "same-origin")) return reply({ error: "Origin required" }, 403);
  const ownerId = await getOwnerId(ctx, env);
  if (!ownerId) return reply({ error: "Forbidden" }, 403);
  if (!env.DB || typeof env.DB.prepare !== "function") return reply({ error: "Cloudflare D1 is not configured" }, 503);
  let body = null;
  if (writes) {
    const parsed = await readJsonBody(request);
    if (parsed.error) return reply({ error: parsed.error }, parsed.status);
    body = parsed.value;
  }
  try {
    if (pathname === "/api/privacy/delete") {
      if (body?.confirm !== DELETE_WORD) return reply({ error: "Confirmation required" }, 400);
      // Em um lote só: ou sai tudo, ou não sai nada.
      // As chamadas de IA de hoje passam para uma linha sem dono: apagar a conta não reabre o teto geral do dia.
      const today = new Date().toISOString().slice(0, 10);
      const keepTotal = env.DB.prepare("INSERT INTO orbe_nutri_ai_usage (owner_id, day, calls) SELECT '', day, calls FROM orbe_nutri_ai_usage WHERE owner_id = ?1 AND day = ?2 ON CONFLICT(owner_id, day) DO UPDATE SET calls = calls + excluded.calls").bind(ownerId, today);
      await env.DB.batch([keepTotal, ...TABLES.map(([table]) => env.DB.prepare(`DELETE FROM ${table} WHERE owner_id = ?1`).bind(ownerId))]);
      return reply({ deleted: true }, 200);
    }
    if (pathname === "/api/privacy/export") return reply(await exportAll(env.DB, ownerId), 200);
    if (pathname === "/api/privacy/accept") {
      if (!Number.isInteger(body?.version) || body.version < 1 || body.version > 1000) return reply({ error: "Invalid version" }, 400);
      // Aceitar de novo não muda a data do primeiro aceite.
      await env.DB.prepare("INSERT INTO privacy_consents (owner_id, version, accepted_at) VALUES (?1, ?2, ?3) ON CONFLICT DO NOTHING")
        .bind(ownerId, body.version, new Date().toISOString()).run();
    }
    const row = await env.DB.prepare("SELECT version, accepted_at FROM privacy_consents WHERE owner_id = ?1 ORDER BY version DESC LIMIT 1").bind(ownerId).first();
    return reply({ version: row?.version ?? null, acceptedAt: row?.accepted_at ?? null }, 200);
  } catch (cause) {
    // Nunca registrar o conteúdo: só o tipo da falha.
    console.error("privacy_failed", cause?.name);
    return reply({ error: "Apply the privacy D1 migration" }, 503);
  }
}
