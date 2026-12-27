/** Pedidos de ajuda: qualquer pessoa da lista envia; só o dono lê e marca como resolvido. */
export const HELP_ROUTES = new Set(["/api/help", "/api/help/done"]);
const [MAX_MESSAGE, MAX_PER_DAY] = [1000, 5];
const FIELDS = ["version", "platform", "build", "pending", "sync", "screen", "error", "at"];

export async function handleHelp(request, env, origin, ctx, { corsHeaders, jsonResponse, getAccount, readJsonBody }) {
  const cors = { ...corsHeaders(origin), "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
  const reply = (body, status) => jsonResponse(body, status, cors);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  const done = new URL(request.url).pathname === "/api/help/done";
  if (request.method !== "POST" && (done || request.method !== "GET")) return reply({ error: "Method not allowed" }, 405);
  if (!origin && !(request.method === "GET" && request.headers.get("Sec-Fetch-Site") === "same-origin")) return reply({ error: "Origin required" }, 403);
  const account = await getAccount(ctx, env);
  if (!account || ((done || request.method === "GET") && !account.owner)) return reply({ error: "Forbidden" }, 403);
  if (!env.DB || typeof env.DB.prepare !== "function") return reply({ error: "Cloudflare D1 is not configured" }, 503);
  try {
    if (request.method === "GET") {
      const { results } = await env.DB.prepare("SELECT owner_id, sent_at, email, message, context_json FROM help_messages ORDER BY sent_at DESC LIMIT 50").all();
      return reply({ messages: results.map((row) => ({ from: row.owner_id, sentAt: row.sent_at, email: row.email, message: row.message, context: JSON.parse(row.context_json) })) }, 200);
    }
    const parsed = await readJsonBody(request);
    if (parsed.error) return reply({ error: parsed.error }, parsed.status);
    const body = parsed.value;
    if (done) {
      if (typeof body?.from !== "string" || typeof body.sentAt !== "string") return reply({ error: "Invalid message" }, 400);
      await env.DB.prepare("DELETE FROM help_messages WHERE owner_id = ?1 AND sent_at = ?2").bind(body.from, body.sentAt).run();
      return reply({ done: true }, 200);
    }
    const message = typeof body?.message === "string" ? body.message.trim() : "";
    if (!message || message.length > MAX_MESSAGE) return reply({ error: "Invalid message" }, 400);
    const context = Object.fromEntries(FIELDS.flatMap((name) => (typeof body.context?.[name] === "string" ? [[name, body.context[name].slice(0, 80)]] : [])));
    const at = new Date().toISOString();
    // Último pedido no mesmo instante: o novo ganha um milésimo a mais, para nenhum se perder.
    const today = await env.DB.prepare("SELECT COUNT(*) AS total, MAX(sent_at) AS last FROM help_messages WHERE owner_id = ?1 AND sent_at >= ?2").bind(account.id, at.slice(0, 10)).first();
    if (today.total >= MAX_PER_DAY) return reply({ error: "Daily limit" }, 429);
    const sentAt = today.last >= at ? new Date(Date.parse(today.last) + 1).toISOString() : at;
    const identity = await ctx.access.getIdentity();
    await env.DB.prepare("INSERT INTO help_messages (owner_id, sent_at, email, message, context_json) VALUES (?1, ?2, ?3, ?4, ?5)")
      .bind(account.id, sentAt, String(identity?.email ?? ""), message, JSON.stringify(context)).run();
    return reply({ sent: true }, 200);
  } catch (cause) {
    console.error("help_failed", cause?.name);
    return reply({ error: "Apply the history D1 migration" }, 503);
  }
}
