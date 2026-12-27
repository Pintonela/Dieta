/** D1 simulado com o SQLite do Node 22.5+, para testes e para `npm run teste` do app. Nunca vai para produção. */
import { readFileSync } from "node:fs";

/** Devolve null quando o Node é antigo e não traz o SQLite. */
export async function createTrainingDatabase({ migrated = true, agreed = true } = {}) {
  let DatabaseSync;
  try {
    ({ DatabaseSync } = await import("node:sqlite"));
  } catch {
    return null;
  }
  const sqlite = new DatabaseSync(":memory:");
  if (migrated) for (const name of ["0002_orbe_nutri_library", "0003_training_history", "0004_orbe_nutri_brain", "0005_training_saved", "0006_evolution_photos", "0007_training_items", "0008_privacy_consents", "0009_history_help", "0010_push"]) sqlite.exec(readFileSync(new URL(`../migrations/${name}.sql`, import.meta.url), "utf8"));
  const statement = (sql, values = []) => ({
    bind: (...next) => statement(sql, next),
    first: async () => sqlite.prepare(sql).get(...values) ?? null,
    all: async () => ({ results: sqlite.prepare(sql).all(...values) }),
    run: async () => ({ meta: { changes: Number(sqlite.prepare(sql).run(...values).changes) } }),
  });
  return {
    sqlite,
    // `agreed`: nos testes que não são do aceite, toda conta já aceitou os termos.
    prepare: (sql) => (agreed && sql.startsWith("SELECT 1 AS ok FROM privacy_consents") ? { bind: () => ({ first: async () => ({ ok: 1 }) }) } : statement(sql)),
    async batch(statements) {
      sqlite.exec("BEGIN");
      try {
        const results = [];
        for (const entry of statements) results.push(await entry.run());
        sqlite.exec("COMMIT");
        return results;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
  };
}
