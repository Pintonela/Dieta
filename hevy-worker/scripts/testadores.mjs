/**
 * Libera ou tira testadores do Norbi: código por e-mail, regra de entrada do Access e o secret ALLOWED_TESTERS, sempre iguais.
 *   node scripts/testadores.mjs                        prepara o login por código, sem mudar a lista
 *   node scripts/testadores.mjs ana@x.com bia@y.com    acrescenta
 *   node scripts/testadores.mjs --tirar ana@x.com      tira
 * Precisa de `npx cf@1.4.0 auth login` e do login do wrangler. A lista fica só em ~/norbi-testadores.txt, fora do repositório público.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const MAX_TESTERS = 20;
export const POLICY_NAME = "Norbi - testadores";
const SESSION = "730h";
const READ_ONLY = ["id", "uid", "aud", "created_at", "updated_at"];

const clean = (text) => text.trim().toLowerCase();
/** Lista final, sem repetição. Lança um erro que não mostra o e-mail inteiro. */
export function nextList(current, { add = [], remove = [] }) {
  for (const entry of [...add, ...remove]) {
    if (!/^[^\s@,;"'<>]+@[^\s@,;"'<>]+\.[a-z]{2,}$/.test(clean(entry))) throw new Error(`E-mail inválido, começando com "${entry.slice(0, 3)}". Nada foi mudado.`);
  }
  const out = new Set(remove.map(clean));
  const list = [...new Set([...current, ...add].map(clean))].filter((email) => email && !out.has(email));
  if (list.length > MAX_TESTERS) throw new Error(`São ${list.length} pessoas, e o limite é ${MAX_TESTERS}. Nada foi mudado.`);
  return list;
}

/** Corpo do PUT: tudo o que o app já tinha, com login só por código e a regra dos testadores. */
export function appBody(app, idpId, policyId) {
  const body = Object.fromEntries(Object.entries(app).filter(([key]) => !READ_ONLY.includes(key)));
  // Só o código por e-mail: convidado não tem conta na Cloudflare. O dono entra pela regra com o e-mail dele.
  body.allowed_idps = [idpId];
  const ids = (app.policies ?? []).map(({ id }) => id);
  if (policyId && !ids.includes(policyId)) ids.push(policyId);
  body.policies = ids.map((id, index) => ({ id, precedence: index + 1 }));
  return body;
}

/** `cf` recebe os argumentos e devolve o JSON; `putSecret` grava o secret. */
export function apply({ aud, list, cf, putSecret, backup = () => {} }) {
  const app = cf(["access", "applications", "list"]).find((entry) => entry.aud === aud);
  if (!app) throw new Error("Não achei o Norbi no Access. O ACCESS_AUD do wrangler.toml mudou?");
  backup(app);
  const pin = cf(["identity-providers", "list"]).find(({ type }) => type === "onetimepin")
    ?? cf(["identity-providers", "create"], { name: "Código por e-mail", type: "onetimepin", config: {} });
  let policyId;
  if (list.length) {
    const rule = { name: POLICY_NAME, decision: "allow", session_duration: SESSION, include: list.map((email) => ({ email: { email } })), exclude: [], require: [] };
    const known = cf(["access", "policies", "list"]).find(({ name }) => name === POLICY_NAME);
    policyId = (known ? cf(["access", "policies", "update", known.id], rule) : cf(["access", "policies", "create"], rule)).id;
  }
  const body = appBody(app, pin.id, policyId);
  const before = JSON.stringify([app.allowed_idps, (app.policies ?? []).map(({ id }) => id)]);
  if (before !== JSON.stringify([body.allowed_idps, body.policies.map(({ id }) => id)])) cf(["access", "applications", "update", app.id], body);
  // O secret vem por último: é ele que abre os dados do Norbi.
  if (list.length) putSecret(list.join(","));
  const after = cf(["access", "applications", "list"]).find((entry) => entry.aud === aud);
  const wanted = body.policies.map(({ id }) => id);
  if (!after || wanted.some((id) => !after.policies.some((policy) => policy.id === id))) throw new Error("O app do Access não ficou como esperado. Confira no painel.");
}

const here = dirname(fileURLToPath(import.meta.url));
const npx = join(dirname(process.execPath), "node_modules", "npm", "bin", "npx-cli.js");
function run(args, input) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [npx, "--yes", ...args], { cwd: join(here, ".."), input, encoding: "utf8", env: { ...process.env, CI: "1" }, timeout: 60_000 });
  // A resposta pode trazer e-mails: o erro mostra só o começo, sem eles.
  if (status !== 0) throw new Error(`Falhou: ${args.slice(0, 5).join(" ")}\n${`${stdout}${stderr}`.replace(/[^\s"]+@[^\s"]+/g, "<e-mail>").slice(0, 600)}`);
  return stdout;
}
function cf(args, body) {
  const text = run(["cf@1.4.0", "zero-trust", ...args, ...(body ? ["--body", JSON.stringify(body)] : [])]);
  return JSON.parse(text.slice(text.search(/^[[{]/m)));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    const args = process.argv.slice(2);
    const removing = args[0] === "--tirar";
    const file = join(homedir(), "norbi-testadores.txt");
    const current = existsSync(file) ? readFileSync(file, "utf8").split(/\s+/).filter(Boolean) : [];
    const list = nextList(current, removing ? { remove: args.slice(1) } : { add: args });
    if (removing && !list.length) throw new Error("Seria a última pessoa da lista. Tire pelo painel da Cloudflare.");
    const aud = /^ACCESS_AUD = "([0-9a-f]+)"/m.exec(readFileSync(join(here, "..", "wrangler.toml"), "utf8"))[1];
    apply({ aud, list, cf, putSecret: (value) => run(["wrangler@4.176.2", "secret", "put", "ALLOWED_TESTERS"], value),
      backup: (app) => writeFileSync(join(homedir(), "norbi-access-antes.json"), JSON.stringify(app, null, 2)) });
    if (args.length) writeFileSync(file, `${list.join("\n")}\n`);
    console.log(`Pronto. Testadores liberados: ${list.length} de ${MAX_TESTERS}.`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
