/**
 * Fotos de evolução. Toda leitura e gravação leva o dono da sessão: uma conta nunca alcança a foto de outra.
 * As fotos antigas, que o site guarda dentro do estado, entram na lista só para leitura.
 */
export const PHOTO_ROUTES = new Set(["/api/photos", "/api/photos/item", "/api/photos/save", "/api/photos/delete"]);

export const PHOTOS_PER_DAY = 4;
const MAX_PHOTOS = 400;
/** Cerca de 300 KB de imagem. */
const MAX_BASE64 = 400_000;
const DAY_MS = 24 * 60 * 60 * 1000;
const isId = (value) => typeof value === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(value);
const isDay = (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);
/** Todo JPEG começa com FF D8 FF, que em base64 é "/9j/". */
export const isJpeg = (value) => typeof value === "string" && value.length >= 100 && value.length <= MAX_BASE64 && value.length % 4 === 0 && value.startsWith("/9j/") && /^[A-Za-z0-9+/]+={0,2}$/.test(value);

/** Fotos do site: `data:image/...;base64,...` dentro do estado. */
async function sitePhotos(db, ownerId) {
  const row = await db.prepare("SELECT state_json FROM app_state WHERE owner_id = ?1").bind(ownerId).first();
  if (!row) return [];
  const photos = JSON.parse(row.state_json)?.photos;
  return (Array.isArray(photos) ? photos : []).filter((photo) => isId(photo?.id) && isDay(photo.date) && typeof photo.dataUrl === "string" && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(photo.dataUrl));
}

const listOwn = async (db, ownerId) => (await db.prepare("SELECT photo_id AS id, taken_on AS date FROM evolution_photos WHERE owner_id = ?1").bind(ownerId).all()).results;

async function save(db, ownerId, body) {
  if (!body || !isId(body.id) || !isDay(body.date) || Date.parse(`${body.date}T00:00:00Z`) > Date.now() + DAY_MS || !isJpeg(body.image)) return [{ error: "Invalid photo" }, 400];
  const own = await listOwn(db, ownerId);
  // Repetir o envio da mesma foto, depois de uma falha de rede, não duplica.
  if (own.some(({ id }) => id === body.id)) return [{ id: body.id }, 200];
  const sameDay = [...own, ...await sitePhotos(db, ownerId)].filter(({ date }) => date === body.date).length;
  if (sameDay >= PHOTOS_PER_DAY || own.length >= MAX_PHOTOS) return [{ error: "Too many photos", code: "limit" }, 409];
  await db.prepare("INSERT INTO evolution_photos (owner_id, photo_id, taken_on, image_base64, saved_at) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT DO NOTHING")
    .bind(ownerId, body.id, body.date, body.image, new Date().toISOString()).run();
  return [{ id: body.id }, 200];
}

export async function handlePhotos(request, env, origin, ctx, { corsHeaders, jsonResponse, getOwnerId, readJsonBody }) {
  const cors = { ...corsHeaders(origin), "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
  const reply = (body, status) => jsonResponse(body, status, cors);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  const { pathname, searchParams } = new URL(request.url);
  const writes = pathname === "/api/photos/save" || pathname === "/api/photos/delete";
  if (request.method !== (writes ? "POST" : "GET")) return reply({ error: "Method not allowed" }, 405);
  // Mesma regra do ORBE Nutri: só páginas conhecidas, provadas por Origin ou Sec-Fetch-Site.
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
    if (pathname === "/api/photos/save") return reply(...await save(env.DB, ownerId, body));
    if (pathname === "/api/photos/delete") {
      if (!isId(body?.id)) return reply({ error: "Invalid photo" }, 400);
      await env.DB.prepare("DELETE FROM evolution_photos WHERE owner_id = ?1 AND photo_id = ?2").bind(ownerId, body.id).run();
      return reply({ id: body.id }, 200);
    }
    if (pathname === "/api/photos/item") {
      const id = searchParams.get("id");
      if (!isId(id)) return reply({ error: "Invalid photo" }, 400);
      const row = await env.DB.prepare("SELECT image_base64 FROM evolution_photos WHERE owner_id = ?1 AND photo_id = ?2").bind(ownerId, id).first();
      const image = row ? `data:image/jpeg;base64,${row.image_base64}` : (await sitePhotos(env.DB, ownerId)).find((photo) => photo.id === id)?.dataUrl;
      return image ? reply({ id, image }, 200) : reply({ error: "Not found" }, 404);
    }
    const own = await listOwn(env.DB, ownerId);
    const site = await sitePhotos(env.DB, ownerId);
    const photos = [...own.map(({ id, date }) => ({ id, date, from: "app" })), ...site.map(({ id, date }) => ({ id, date, from: "site" }))];
    return reply({ photos: photos.sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id)), perDay: PHOTOS_PER_DAY }, 200);
  } catch (cause) {
    // Nunca registrar o conteúdo: só o tipo da falha.
    console.error("evolution_photos_failed", cause?.name);
    return reply({ error: "Apply the photos D1 migration" }, 503);
  }
}
