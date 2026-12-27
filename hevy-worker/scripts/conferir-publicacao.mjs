/**
 * Confere, depois de publicar, se o app Android instalado consegue mesmo receber a atualização.
 *   node hevy-worker/scripts/conferir-publicacao.mjs mobile/dist-arquivos
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const SITE = "https://baixar.appnorbi.com.br/";
export const manifestsIn = (names) => names.filter((name) => /^android-\d+(\.json)?$/.test(name));

/** O que está errado no ar, em uma frase, ou `null`. */
export async function wrongWith(name, expected, get) {
  const response = await get(SITE + name);
  if (!response.ok) return `${name}: respondeu ${response.status}`;
  if (name.startsWith("android-") && response.headers.get("expo-protocol-version") !== "1") return `${name}: sem o cabeçalho expo-protocol-version`;
  return (await response.text()) === expected ? null : `${name}: ainda é outra versão`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const folder = process.argv[2];
  const names = [...manifestsIn(readdirSync(folder)), "versao.json"];
  if (names.length < 2) throw new Error("Nenhuma atualização do Android na pasta.");
  let wrong = [];
  // A Cloudflare leva alguns segundos para trocar os arquivos em todo lugar.
  for (let attempt = 0; attempt < 12; attempt += 1) {
    wrong = (await Promise.all(names.map((name) => wrongWith(name, readFileSync(join(folder, name), "utf8"), (url) => fetch(url, { cache: "no-store" })).catch((cause) => `${name}: ${cause.name}`)))).filter(Boolean);
    if (!wrong.length) break;
    await new Promise((done) => setTimeout(done, 5000));
  }
  if (wrong.length) throw new Error(wrong.join("; "));
  console.log(`No ar: ${names.join(", ")}`);
}
