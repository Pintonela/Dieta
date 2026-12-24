import assert from "node:assert/strict";
import { test } from "node:test";
import { appBody, apply, nextList, POLICY_NAME } from "../scripts/testadores.mjs";

const norbi = () => ({ id: "app", uid: "app", aud: "norbi", name: "Norbi", type: "self_hosted", destinations: [{ type: "worker", worker_id: "w" }], allowed_idps: ["conta"], session_duration: "24h", options_preflight_bypass: true, policies: [{ id: "dono", precedence: 1 }] });
const cloud = () => {
  const state = { idps: [{ id: "conta", type: "cloudflare" }], policies: [{ id: "dono", name: "Cloudflare account members" }], apps: [{ id: "outro", aud: "x", policies: [] }, norbi()], secret: null, calls: [] };
  const cf = (args, body) => {
    const [kind, action, id] = args[0] === "access" ? args.slice(1) : args;
    if (action !== "list") state.calls.push(`${kind} ${action}`);
    if (kind === "identity-providers") return action === "list" ? state.idps : state.idps[state.idps.push({ id: "pin", ...body }) - 1];
    if (kind === "policies") {
      if (action === "list") return state.policies;
      if (action === "create") return state.policies[state.policies.push({ id: "testadores", ...body }) - 1];
      return Object.assign(state.policies.find((entry) => entry.id === id), body);
    }
    return action === "list" ? structuredClone(state.apps) : Object.assign(state.apps.find((entry) => entry.id === id), body);
  };
  return { state, run: (list) => apply({ aud: "norbi", list, cf, putSecret: (value) => { state.secret = value; } }) };
};

test("a lista não repete, respeita o limite e recusa e-mail estranho sem mostrá-lo", () => {
  assert.deepEqual(nextList(["ana@example.com"], { add: [" ANA@example.com", "bia@example.com"] }), ["ana@example.com", "bia@example.com"]);
  assert.deepEqual(nextList(["ana@example.com", "bia@example.com"], { remove: ["Ana@example.com"] }), ["bia@example.com"]);
  for (const bad of ["ana", "ana@example", "a,b@example.com", "a@b@example.com", ""]) assert.throws(() => nextList([], { add: [bad] }), /inválido/);
  assert.throws(() => nextList([], { add: ["segredo@exemplo"] }), (error) => !error.message.includes("segredo"));
  assert.throws(() => nextList([], { add: Array.from({ length: 21 }, (_, index) => `p${index}@example.com`) }), /limite/);
});

test("prepara o login por código sem abrir para ninguém novo", () => {
  const { state, run } = cloud();
  run([]);
  assert.deepEqual([state.apps[1].allowed_idps, state.apps[1].policies.map(({ id }) => id), state.secret], [["pin"], ["dono"], null]);
  run([]);
  assert.deepEqual(state.calls, ["identity-providers create", "applications update"]);
});

test("libera a lista só no Norbi, mantém o dono e o resto da configuração", () => {
  const { state, run } = cloud();
  run(["ana@example.com"]);
  run(["ana@example.com", "bia@example.com"]);
  const rules = state.policies.filter(({ name }) => name === POLICY_NAME);
  assert.deepEqual([rules.length, rules[0].decision, rules[0].include.map(({ email }) => email.email)], [1, "allow", ["ana@example.com", "bia@example.com"]]);
  assert.deepEqual([state.secret, state.apps[1].policies.map(({ id }) => id), state.apps[1].options_preflight_bypass, state.apps[1].destinations], ["ana@example.com,bia@example.com", ["dono", "testadores"], true, norbi().destinations]);
  assert.deepEqual(state.apps[0], { id: "outro", aud: "x", policies: [] });
  assert.deepEqual(appBody({ ...norbi(), allowed_idps: [] }, "pin").allowed_idps, ["pin"]);
  assert.equal("aud" in appBody(norbi(), "pin"), false);
});
