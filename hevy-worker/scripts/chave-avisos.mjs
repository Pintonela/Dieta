/**
 * Cria a chave dos lembretes do iPhone e do navegador e guarda direto no secret VAPID_PRIVATE_KEY, sem mostrar nem gravar em arquivo.
 *   node scripts/chave-avisos.mjs
 * Roda uma vez só: trocar a chave desliga os avisos de quem já ligou.
 */
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const npx = join(dirname(process.execPath), "node_modules", "npm", "bin", "npx-cli.js");
const wrangler = (args, input) => spawnSync(process.execPath, [npx, "--yes", "wrangler@4.176.2", "secret", ...args], { cwd: join(here, ".."), input, encoding: "utf8", env: { ...process.env, CI: "1" }, timeout: 60_000 });

const listed = wrangler(["list"]);
if (listed.status !== 0) {
  console.error("Não consegui ler a lista de secrets. Confira o login do wrangler. Nada foi mudado.");
  process.exitCode = 1;
} else if (listed.stdout.includes('"VAPID_PRIVATE_KEY"')) {
  console.log("A chave já existe. Nada foi mudado.");
} else {
  const { privateKey } = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const { x, y, d } = await crypto.subtle.exportKey("jwk", privateKey);
  const { status } = wrangler(["put", "VAPID_PRIVATE_KEY"], JSON.stringify({ x, y, d }));
  if (status !== 0) process.exitCode = 1;
  console.log(status === 0 ? "Pronto. A chave está guardada na Cloudflare." : "Não consegui guardar a chave. Nada foi mudado.");
}
