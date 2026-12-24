/** Rotinas, treinos montados e exercícios criados no app, guardados no D1. Nada daqui passa pelo Hevy. */
import { isRecord } from "./training.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_SENT = 100;
const MAX_KNOWN = 2000;
const MAX_ITEM_CHARS = 60_000;
const MAX_ITEMS = 1000;
const KINDS = new Set(["rotina", "treino", "exercicio"]);
const isId = (value) => typeof value === "string" && /^[\x21-\x7e]{1,200}$/.test(value);
/** Só o formato de `toISOString`: a comparação entre versões é feita como texto. */
const isMoment = (value) => typeof value === "string" && value.length === 24 && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;

function parseItem(item, now) {
  if (!isRecord(item) || !isId(item.id) || !KINDS.has(item.kind) || !isMoment(item.updatedAt) || Date.parse(item.updatedAt) > now + DAY_MS) return null;
  if (item.content !== null && !isRecord(item.content)) return null;
  const content = item.content === null ? null : JSON.stringify(item.content);
  if (content !== null && content.length > MAX_ITEM_CHARS) return null;
  return { id: item.id, kind: item.kind, updatedAt: item.updatedAt, content };
}

/**
 * Recebe o que mudou no aparelho e devolve só o que ele ainda não tem.
 * `known` traz a versão de cada item no aparelho. Entre duas versões, vale a mais nova.
 */
export async function syncSaved(db, ownerId, body) {
  const invalid = { status: 400, body: { error: "Invalid items" } };
  if (!isRecord(body) || !Array.isArray(body.items) || body.items.length > MAX_SENT || !isRecord(body.known) || Object.keys(body.known).length > MAX_KNOWN) return invalid;
  const items = body.items.map((item) => parseItem(item, Date.now()));
  if (items.includes(null) || new Set(items.map(({ id }) => id)).size !== items.length) return invalid;
  if (items.length) {
    const { total } = await db.prepare(
      "SELECT COUNT(*) AS total FROM training_items WHERE owner_id = ?1 AND content_json IS NOT NULL AND item_id NOT IN (SELECT json_extract(value, '$.id') FROM json_each(?2))",
    ).bind(ownerId, JSON.stringify(items.map(({ id }) => ({ id })))).first();
    if (total + items.length > MAX_ITEMS) return { status: 409, body: { error: "Too many items", code: "limit" } };
    await db.prepare(
      `INSERT INTO training_items (owner_id, item_id, kind, content_json, updated_at, saved_at)
       SELECT ?1, json_extract(value, '$.id'), json_extract(value, '$.kind'), json_extract(value, '$.content'), json_extract(value, '$.updatedAt'), ?3
       FROM json_each(?2) WHERE true
       ON CONFLICT(owner_id, item_id) DO UPDATE SET
         kind = excluded.kind, content_json = excluded.content_json, updated_at = excluded.updated_at, saved_at = excluded.saved_at
       WHERE excluded.updated_at > training_items.updated_at`,
    ).bind(ownerId, JSON.stringify(items), new Date().toISOString()).run();
  }
  // O que o aparelho acabou de mandar já conta como conhecido, se foi aceito.
  const known = { ...body.known, ...Object.fromEntries(items.map(({ id, updatedAt }) => [id, updatedAt])) };
  const { results } = await db.prepare(
    `SELECT s.item_id, s.kind, s.content_json, s.updated_at FROM training_items s
     WHERE s.owner_id = ?1 AND NOT EXISTS (SELECT 1 FROM json_each(?2) k WHERE k.key = s.item_id AND k.value = s.updated_at)
     ORDER BY s.updated_at DESC, s.item_id`,
  ).bind(ownerId, JSON.stringify(known)).all();
  return { status: 200, body: { items: results.map((row) => ({
    id: row.item_id, kind: row.kind, updatedAt: row.updated_at, content: row.content_json === null ? null : JSON.parse(row.content_json),
  })) } };
}
