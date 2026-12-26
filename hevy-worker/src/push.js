/**
 * Lembretes no iPhone e no navegador (Web Push). O aviso vai vazio: quem escreve o texto é o próprio aparelho,
 * então a Apple e o Google não recebem o que a pessoa come ou treina. A chave fica no secret VAPID_PRIVATE_KEY (JWK).
 */
export const PUSH_ROUTES = new Set(["/api/push", "/api/push/save", "/api/push/remove"]);
const WEEK = 7 * 1440;
export const TICK_MINUTES = 5;
const [MAX_TIMES, MAX_DEVICES, MAX_ENDPOINT] = [200, 5, 1000];
/** Um lembrete muito atrasado só atrapalha: depois disso o serviço de avisos desiste. */
const TTL_SECONDS = 1800;
/** Só os serviços de aviso conhecidos: o Worker nunca chama um endereço qualquer. */
const HOSTS = [/(^|\.)push\.apple\.com$/, /^fcm\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)notify\.windows\.com$/];

const base64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromBase64url = (text) => Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (char) => char.charCodeAt(0));
const encode = (value) => base64url(new TextEncoder().encode(JSON.stringify(value)));

/** `null` sem a chave ou com ela malformada: os lembretes ficam indisponíveis, e o resto do app segue. */
function readKey(env) {
  try {
    const { x, y, d } = JSON.parse(env.VAPID_PRIVATE_KEY);
    if (![x, y, d].every((part) => typeof part === "string" && fromBase64url(part).length === 32)) return null;
    return { jwk: { kty: "EC", crv: "P-256", x, y, d }, public: base64url(Uint8Array.from([4, ...fromBase64url(x), ...fromBase64url(y)])) };
  } catch {
    return null;
  }
}

function readEndpoint(value) {
  if (typeof value !== "string" || value.length > MAX_ENDPOINT) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.port && !url.username && HOSTS.some((host) => host.test(url.hostname)) ? url.href : null;
  } catch {
    return null;
  }
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** Minuto da semana naquele fuso. Lança um erro quando o fuso não existe. */
export function minuteOfWeek(time, zone) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: zone, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(time).map(({ type, value }) => [type, value]));
  return DAYS.indexOf(parts.weekday) * 1440 + Number(parts.hour) * 60 + Number(parts.minute);
}
/** Algum horário nos últimos cinco minutos, contando o de agora. Cada execução olha uma janela só dela. */
export const isDue = (times, now) => times.some((at) => (now - at + WEEK) % WEEK < TICK_MINUTES);

const readTimes = (value) => (Array.isArray(value) && value.length > 0 && value.length <= MAX_TIMES && value.every((at) => Number.isInteger(at) && at >= 0 && at < WEEK) ? [...new Set(value)].sort((a, b) => a - b) : null);
function readZone(value) {
  if (typeof value !== "string" || value.length > 60) return null;
  try {
    minuteOfWeek(0, value);
    return value;
  } catch {
    return null;
  }
}

export async function handlePush(request, env, origin, ctx, { corsHeaders, jsonResponse, getAccount, readJsonBody }) {
  const cors = { ...corsHeaders(origin), "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
  const reply = (body, status) => jsonResponse(body, status, cors);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  const { pathname } = new URL(request.url);
  if (request.method !== (pathname === "/api/push" ? "GET" : "POST")) return reply({ error: "Method not allowed" }, 405);
  if (!origin && !(request.method === "GET" && request.headers.get("Sec-Fetch-Site") === "same-origin")) return reply({ error: "Origin required" }, 403);
  const account = await getAccount(ctx, env);
  if (!account) return reply({ error: "Forbidden" }, 403);
  if (request.method === "GET") return reply({ key: readKey(env)?.public ?? null }, 200);
  if (!env.DB || typeof env.DB.prepare !== "function") return reply({ error: "Cloudflare D1 is not configured" }, 503);
  const parsed = await readJsonBody(request);
  if (parsed.error) return reply({ error: parsed.error }, parsed.status);
  const endpoint = readEndpoint(parsed.value?.endpoint);
  if (!endpoint) return reply({ error: "Invalid endpoint" }, 400);
  try {
    if (pathname === "/api/push/remove") {
      await env.DB.prepare("DELETE FROM push_devices WHERE owner_id = ?1 AND endpoint = ?2").bind(account.id, endpoint).run();
      return reply({ removed: true }, 200);
    }
    const [times, zone] = [readTimes(parsed.value.times), readZone(parsed.value.zone)];
    if (!times || !zone) return reply({ error: "Invalid schedule" }, 400);
    if (!readKey(env)) return reply({ error: "Push is not configured" }, 503);
    await env.DB.batch([
      // O mesmo aparelho com outra conta: vale só a última, para o aviso não chegar a quem saiu.
      env.DB.prepare("DELETE FROM push_devices WHERE endpoint = ?1").bind(endpoint),
      env.DB.prepare("INSERT INTO push_devices (owner_id, endpoint, times_json, zone, saved_at) VALUES (?1, ?2, ?3, ?4, ?5)")
        .bind(account.id, endpoint, JSON.stringify(times), zone, new Date().toISOString()),
      env.DB.prepare("DELETE FROM push_devices WHERE owner_id = ?1 AND endpoint NOT IN (SELECT endpoint FROM push_devices WHERE owner_id = ?1 ORDER BY saved_at DESC, endpoint = ?2 DESC LIMIT ?3)")
        .bind(account.id, endpoint, MAX_DEVICES),
    ]);
    return reply({ saved: true }, 200);
  } catch (cause) {
    console.error("push_failed", cause?.name);
    return reply({ error: "Apply the push D1 migration" }, 503);
  }
}

/** Assinatura que prova ao serviço de avisos quem está mandando. Uma por serviço. */
async function signFor(audience, key, time) {
  const secret = await crypto.subtle.importKey("jwk", key.jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const text = `${encode({ typ: "JWT", alg: "ES256" })}.${encode({ aud: audience, exp: Math.floor(time / 1000) + 3600, sub: "https://appnorbi.com.br" })}`;
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, secret, new TextEncoder().encode(text));
  return `vapid t=${text}.${base64url(signature)}, k=${key.public}`;
}

/** Manda os avisos desta janela. Aparelho que não existe mais sai da lista. */
export async function sendDue(env, time, allowed) {
  const key = readKey(env);
  if (!key || !env.DB) return 0;
  const { results } = await env.DB.prepare("SELECT owner_id, endpoint, times_json, zone FROM push_devices").all();
  const minutes = new Map();
  const due = results.filter(({ owner_id: owner, times_json: times, zone }) => {
    if (!allowed.has(owner)) return false;
    if (!minutes.has(zone)) minutes.set(zone, minuteOfWeek(time, zone));
    return isDue(JSON.parse(times), minutes.get(zone));
  });
  const signed = new Map();
  for (const { endpoint } of due) {
    const { origin } = new URL(endpoint);
    if (!signed.has(origin)) signed.set(origin, await signFor(origin, key, time));
  }
  await Promise.all(due.map(async ({ endpoint }) => {
    try {
      const { status } = await fetch(endpoint, { method: "POST", headers: { Authorization: signed.get(new URL(endpoint).origin), TTL: String(TTL_SECONDS), Urgency: "normal", "Content-Length": "0" } });
      if (status === 404 || status === 410) await env.DB.prepare("DELETE FROM push_devices WHERE endpoint = ?1").bind(endpoint).run();
      else if (status >= 400) console.error("push_refused", status);
    } catch (cause) {
      console.error("push_send_failed", cause?.name);
    }
  }));
  return due.length;
}
