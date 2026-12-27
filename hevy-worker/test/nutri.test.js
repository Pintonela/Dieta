import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import worker from "../src/index.js";
import { gradeStudies, printToJson, TOPICS } from "../src/nutri.js";
import { createTrainingDatabase } from "../test-support/d1-sqlite.js";

const app = "https://dieta-hevy-proxy.example.workers.dev";
const env = { ALLOWED_ORIGIN: "https://pintonela.github.io", ALLOWED_EMAIL: "owner@example.com" };
const as = (email) => ({ access: { getIdentity: async () => ({ email }) } });
const originalFetch = globalThis.fetch;
const originalError = console.error;
afterEach(() => { globalThis.fetch = originalFetch; console.error = originalError; });

const call = async (extra, path, { body, origin = body ? app : null, ctx = as("owner@example.com"), method = body ? "POST" : "GET", site = body ? null : "same-origin" } = {}) => {
  const response = await worker.fetch(new Request(app + path, { method, headers: { ...(origin ? { Origin: origin } : {}), ...(site ? { "Sec-Fetch-Site": site } : {}), ...(body ? { "Content-Type": "application/json" } : {}) }, body: body && JSON.stringify(body) }), { ...env, ...extra }, ctx);
  return { status: response.status, body: await response.json() };
};
const article = (id, { title = "Protein and resistance training", types = ["Meta-Analysis"], year = 2024, text = "Protein helps.", extra = "", author = ["Silva", "A"] } = {}) =>
  `<PubmedArticle><PMID Version="1">${id}</PMID><PubDate><Year>${year}</Year></PubDate><ISOAbbreviation>J Test</ISOAbbreviation><ArticleTitle>${title}</ArticleTitle><AbstractText Label="RESULTS">Numbers.</AbstractText><AbstractText Label="CONCLUSIONS">${text}</AbstractText><Author ValidYN="Y"><LastName>${author[0]}</LastName><Initials>${author[1]}</Initials></Author>${types.map((type) => `<PublicationType UI="D">${type}</PublicationType>`).join("")}${extra}</PubmedArticle>`;

test("o filtro fica só com os melhores estudos e explica o resto", () => {
  const { studies, discarded } = gradeStudies([
    article(1, { types: ["Randomized Controlled Trial"], text: "p &lt; 0.05 &#x2265; 1.6" }), article(2), article(3, { author: ["Phillips", "SM"] }),
    article(4, { types: ["Editorial", "Meta-Analysis"] }), article(5, { types: ["Meta-Analysis", "Retracted Publication"] }), article(6, { extra: '<CommentsCorrections RefType="RetractionIn"></CommentsCorrections>' }),
    article(7, { types: ["Review"] }), article(8, { extra: "<DescriptorName>Animals</DescriptorName>" }), article(9, { title: "Semaglutide and protein" }),
    article(10, { title: "Protein in older adults" }), article(11, { types: ["Randomized Controlled Trial"], text: "Low certainty of evidence." }), article(12, { types: ["Randomized Controlled Trial"], year: 1999 }),
  ].join(""), 2026);
  assert.deepEqual(studies.map(({ id }) => id), ["3", "2", "1"]);
  assert.deepEqual(studies.map(({ level }) => level), ["forte", "forte", "moderada"]);
  assert.equal(studies[0].researcher, "Phillips SM");
  assert.equal(studies[2].conclusion, "p < 0.05 ≥ 1.6");
  assert.deepEqual(discarded, { invalid: 3, design: 1, animals: 1, scope: 1, weaker: 3 });
});

test("textos dos estudos viram texto puro, com cada código lido uma vez", () => {
  const read = (text) => gradeStudies(article(1, { text }), 2026).studies[0].conclusion;
  assert.equal(read("Ganho de <i>massa</i> <b>magra</b> &amp; for&#231;a"), "Ganho de massa magra & força");
  assert.equal(read("A <scr<script>ipt>x</script> B"), "A script>x B");
  assert.equal(read("resto <script"), "resto script");
  assert.equal(read("p &amp;lt; 1 &#99999999;&#xD800; fim"), "p &lt; 1 fim");
});

test("o PubMed só recebe os temas fixos, e a cópia evita nova busca", async (t) => {
  const DB = await createTrainingDatabase();
  if (!DB) return t.skip("este Node não traz o SQLite");
  const calls = [];
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    calls.push(url);
    assert.equal(url.origin, "https://eutils.ncbi.nlm.nih.gov");
    assert.doesNotMatch(decodeURIComponent(url.href), /owner|example\.com/);
    return url.pathname.endsWith("esearch.fcgi") ? Response.json({ esearchresult: { idlist: ["1", "2", "x&id=9"] } }) : new Response(article(1) + article(2));
  };
  const first = await call({ DB }, "/api/nutri/evidence?topic=proteina&q=segredo");
  assert.equal(first.status, 200);
  assert.equal(first.body.studies.length, 2);
  assert.equal(calls.length, 3);
  assert.equal(calls[2].searchParams.get("id"), "1,2");
  assert.ok(calls.every((url) => !url.href.includes("segredo")));
  await call({ DB }, "/api/nutri/evidence?topic=proteina");
  assert.equal(calls.length, 3);
  DB.sqlite.exec("UPDATE orbe_nutri_evidence SET fetched_at = 1");
  globalThis.fetch = async () => new Response("", { status: 500 });
  assert.equal((await call({ DB }, "/api/nutri/evidence?topic=proteina")).body.studies.length, 2, "com o PubMed fora, vale a cópia antiga");
  // Resposta 200 sem nenhum artigo também é falha: não apaga a cópia boa nem fica guardada.
  for (const [ids, xml] of [[["1"], "<ERROR>busy</ERROR>"], [[], ""]]) {
    globalThis.fetch = async (input) => String(input).includes("esearch") ? Response.json({ esearchresult: { idlist: ids } }) : new Response(xml);
    assert.equal((await call({ DB }, "/api/nutri/evidence?topic=proteina")).body.studies.length, 2);
    assert.equal((await call({ DB }, "/api/nutri/evidence?topic=treino")).status, 502);
  }
  globalThis.fetch = async () => new Response("", { status: 500 });
  assert.equal((await call({ DB }, "/api/nutri/evidence?topic=treino")).status, 502);
  assert.equal((await call({ DB }, "/api/nutri/evidence?topic=constructor")).status, 400);
  assert.equal(Object.keys(TOPICS).length, 10);
});

test("só o dono, em página conhecida, usa o caderno e a IA", async () => {
  const AI = { run: async () => assert.fail("não pode chamar a IA") };
  const note = { id: "nota-1", title: "a", source: "b", content: "c" };
  assert.equal((await call({ AI }, "/api/nutri/ai", { body: { prompt: "oi" }, ctx: as("outra@example.com") })).status, 403);
  assert.equal((await call({ AI }, "/api/nutri/ai", { body: { prompt: "oi" }, origin: "https://mal.example" })).status, 403);
  assert.equal((await call({ AI }, "/api/nutri/ai", { body: { prompt: "oi" }, origin: null })).status, 403);
  assert.equal((await call({}, "/api/nutri/notes", { body: note, origin: null })).status, 403);
  assert.equal((await call({}, "/api/nutri/notes", { body: note, origin: null, site: "same-origin" })).status, 403);
  for (const path of ["/api/nutri/notes", "/api/nutri/evidence?topic=treino"]) {
    for (const site of [null, "none", "same-site", "cross-site"]) assert.equal((await call({}, path, { site })).status, 403, `${path} ${site}`);
  }
  assert.equal((await call({}, "/api/nutri/notes", { origin: env.ALLOWED_ORIGIN, site: null })).status, 403, "o site do GitHub Pages não alcança as rotas do app");
  assert.equal((await call({}, "/api/nutri/notes", { ctx: as("outra@example.com") })).status, 403);
  assert.equal((await call({ AI }, "/api/nutri/ai")).status, 405);
  assert.equal((await call({ AI }, "/api/nutri/ai", { body: { prompt: "oi" } })).status, 503, "sem banco não há limite, então não há IA");
});

test("o caderno guarda, corrige e apaga só o que é do dono", async (t) => {
  const DB = await createTrainingDatabase();
  if (!DB) return t.skip("este Node não traz o SQLite");
  const note = { id: "nota-1", title: " Proteína ", source: "Aula", content: "1,6 g por kg" };
  assert.equal((await call({ DB }, "/api/nutri/notes", { body: note })).status, 200);
  assert.equal((await call({ DB }, "/api/nutri/notes", { body: { ...note, content: "corrigido" } })).status, 200);
  const { notes } = (await call({ DB }, "/api/nutri/notes")).body;
  assert.deepEqual(notes.map(({ title, content }) => [title, content]), [["Proteína", "corrigido"]]);
  for (const bad of [{ ...note, id: "../x" }, { ...note, title: "" }, { ...note, content: "x".repeat(4001) }]) assert.equal((await call({ DB }, "/api/nutri/notes", { body: bad })).status, 400);
  assert.equal((await call({ DB, ALLOWED_EMAIL: "outra@example.com" }, "/api/nutri/notes", { ctx: as("outra@example.com") })).body.notes.length, 0);
  await call({ DB }, "/api/nutri/notes", { body: { id: "nota-1", remove: true } });
  assert.equal((await call({ DB }, "/api/nutri/notes")).body.notes.length, 0);
});

test("a IA responde, para no limite do dia e não vaza o erro", async (t) => {
  const DB = await createTrainingDatabase();
  if (!DB) return t.skip("este Node não traz o SQLite");
  const logged = [];
  console.error = (...parts) => logged.push(parts.join(" "));
  let runs = 0;
  const AI = { run: async (_model, { messages }) => { runs += 1; assert.equal(messages[1].content, "pergunta"); return { choices: [{ message: { content: " resposta " } }] }; } };
  const ask = (ai = AI) => call({ DB, AI: ai }, "/api/nutri/ai", { body: { prompt: "pergunta" } });
  assert.deepEqual((await ask()).body, { text: "resposta", left: 24 });
  assert.equal((await ask({ run: async () => { throw new Error("SEGREDO pergunta"); } })).status, 502);
  assert.doesNotMatch(logged.join(" "), /SEGREDO|pergunta/);
  for (let index = 0; index < 23; index += 1) await ask();
  assert.equal((await ask()).status, 429);
  assert.equal(runs, 24);
  // Outra conta tem o próprio limite, até a soma de todas chegar ao teto do dia.
  const today = new Date().toISOString().slice(0, 10);
  await DB.prepare("DELETE FROM orbe_nutri_ai_usage").run();
  const others = (calls) => DB.prepare("INSERT OR REPLACE INTO orbe_nutri_ai_usage (owner_id, day, calls) VALUES ('outras', ?1, ?2)").bind(today, calls).run();
  await others(249);
  assert.equal((await ask()).body.left, 24);
  assert.equal((await ask()).status, 429);
  assert.equal(runs, 25);
  assert.equal((await call({ DB, AI }, "/api/nutri/ai", { body: { prompt: "x".repeat(40001) } })).status, 400);
});

test("foto do prato: confere a imagem, conta no limite e não guarda nada", async (t) => {
  const DB = await createTrainingDatabase();
  if (!DB) return t.skip("Node sem SQLite");
  const seen = [];
  const AI = { run: async (model, input) => { seen.push([model, input]); return { choices: [{ message: { content: '{"alimentos":[]}' } }] }; } };
  const image = `/9j/${"A".repeat(200)}`;
  const plate = (body, ctx) => call({ DB, AI }, "/api/nutri/plate", { body, ...(ctx ? { ctx } : {}) });
  assert.equal((await plate({ image: "iVBOR", foods: [] })).status, 400);
  assert.equal((await plate({ image })).status, 400);
  assert.equal((await plate({ image, foods: [] }, as("outra@example.com"))).status, 403);
  assert.equal((await call({ DB, AI }, "/api/nutri/plate")).status, 405);
  assert.equal(seen.length, 0);
  const { status, body } = await plate({ image, foods: ["Arroz\nbranco", 7] });
  assert.deepEqual([status, body.left], [200, 24]);
  const [model, input] = seen[0];
  assert.match(model, /gemma-4/);
  assert.match(input.messages[1].content[0].text, /exatamente: Arroz branco\./);
  assert.equal(input.messages[1].content[1].image_url.url, `data:image/jpeg;base64,${image}`);
  // Print da dieta: mesmo limite e mesma conferência, outro pedido.
  assert.equal((await plate({ image, foods: [], kind: "outro" })).status, 400);
  assert.equal((await plate({ image, foods: ["Arroz"], kind: "diet" })).body.left, 23);
  const [system, user] = seen[1][1].messages;
  assert.match(system.content, /Ignore nomes de pessoas/);
  assert.match(user.content[0].text, /dieta/);
  assert.equal(seen[1][1].chat_template_kwargs.enable_thinking, false);
  // Resposta cortada no meio não vira uma dieta com comida faltando.
  const cut = { run: async () => ({ choices: [{ finish_reason: "length", message: { content: "# Almoço\nArroz|150|S|130" } }] }) };
  assert.equal((await call({ DB, AI: cut }, "/api/nutri/plate", { body: { image, foods: [], kind: "diet" } })).status, 422);
});

test("as linhas curtas do print viram o JSON que o app já lê", () => {
  const read = (answer) => JSON.parse(printToJson(answer)).alimentos;
  assert.deepEqual(read("# Café da manhã\nPão francês|50|S|300\n- Mamão | 90,5 g | N | 45\n\n# Almoço\nSopa da casa|?|N|"), [
    { refeicao: "Café da manhã", nome: "Pão francês", gramas: 50, escrito: true, kcal100: 300 },
    { refeicao: "Café da manhã", nome: "Mamão", gramas: 90.5, escrito: false, kcal100: 45 },
    { refeicao: "Almoço", nome: "Sopa da casa", gramas: null, escrito: false, kcal100: null },
  ]);
  assert.deepEqual(read("NADA"), []);
  // Se a IA teimar no formato antigo, ele segue como veio.
  assert.equal(printToJson('{"alimentos":[]}'), '{"alimentos":[]}');
});

test("a foto do prato vem em linhas curtas e chega ao app em JSON, com a medida caseira", async () => {
  const { plateToJson } = await import("../src/nutri.js");
  assert.deepEqual(JSON.parse(plateToJson("Arroz cozido|4 colheres de sopa|100|128\n- Farofa|1 colher|30,5|400\nsem barras")).alimentos, [
    { nome: "Arroz cozido", medida: "4 colheres de sopa", gramas: 100, kcal100: 128 }, { nome: "Farofa", medida: "1 colher", gramas: 30.5, kcal100: 400 },
  ]);
  const read = (line) => JSON.parse(plateToJson(line)).alimentos.map(({ nome, gramas, kcal100 }) => [nome, gramas, kcal100]);
  assert.deepEqual(read("1. Arroz|2 colheres|cerca de 100 g|~128"), [["Arroz", 100, 128]]);
  assert.deepEqual(read("Sopa|1 prato|1.200|45,5|"), [["Sopa", 1200, 45.5]]);
  assert.deepEqual(read("Arroz|100|128"), [["Arroz", 100, 128]]);
  assert.deepEqual(read("Arroz|4 colheres|100"), [["Arroz", 100, null]]);
  assert.deepEqual(read("Azeite|1 fio|0.125|884"), [["Azeite", 0.125, 884]]);
  assert.deepEqual(read("Molho|um pouco|a gosto|60"), [["Molho", null, 60]]);
  assert.deepEqual(read("nome|medida|gramas|calorias\n---|---|---|---"), []);
  assert.deepEqual(JSON.parse(plateToJson("NADA")), { alimentos: [] });
  assert.equal(plateToJson("{\"alimentos\":[]}"), "{\"alimentos\":[]}");
});

test("cota gratuita da IA acabou: o app recebe o aviso de limite, e não um erro qualquer", async () => {
  const fail = (message) => ({ run: async () => { throw new Error(message); } });
  const ask = (AI) => call({ DB: { prepare: () => ({ bind: () => ({ first: async () => ({ calls: 1 }) }) }) }, AI }, "/api/nutri/ai", { body: { prompt: "pergunta" } });
  assert.equal((await ask(fail("4006: you have used up your daily free allocation"))).status, 429);
  assert.equal((await ask(fail("outro erro"))).status, 502);
});
