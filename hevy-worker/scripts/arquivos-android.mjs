/**
 * Junta em mobile/dist-arquivos o que o app Android baixa: a atualização (mobile/dist-app) e o instalador, em partes de até 20 MB.
 *   node hevy-worker/scripts/arquivos-android.mjs [caminho do Norbi.apk]
 */
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const PART = 20 * 1024 * 1024;

/** Sem o `expo-protocol-version`, o app instalado recusa a atualização inteira ("Legacy manifests are no longer supported"). */
export const HEADERS = "/android-*\n  expo-protocol-version: 1\n  expo-sfv-version: 0\n  Cache-Control: no-cache\n";

/** O nome leva a marca do conteúdo: durante a troca, ninguém recebe metade de cada versão. */
export function splitApk(bytes, size = PART) {
  const mark = createHash("sha256").update(bytes).digest("hex").slice(0, 16);
  const parts = Array.from({ length: Math.ceil(bytes.length / size) }, (_, index) => ({ name: `norbi-apk-${mark}-${index + 1}.bin`, bytes: bytes.subarray(index * size, (index + 1) * size) }));
  return { list: { size: bytes.length, parts: parts.map(({ name }) => name) }, parts };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const mobile = fileURLToPath(new URL("../../mobile/", import.meta.url));
  const out = join(mobile, "dist-arquivos");
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out);
  cpSync(join(mobile, "dist-app"), out, { recursive: true });
  writeFileSync(join(out, "_headers"), HEADERS);
  const [apk] = process.argv.slice(2);
  if (apk) {
    const { list, parts } = splitApk(readFileSync(apk));
    for (const { name, bytes } of parts) writeFileSync(join(out, name), bytes);
    writeFileSync(join(out, "norbi-apk.json"), JSON.stringify(list));
  }
  console.log(apk ? "Pronto, com o instalador." : "Pronto, sem o instalador.");
}
