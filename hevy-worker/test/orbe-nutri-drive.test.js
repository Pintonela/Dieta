import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import worker from "../src/index.js";

const origin = "https://pintonela.github.io";
const env = {
  ALLOWED_ORIGIN: origin,
  ALLOWED_EMAIL: "owner@example.com",
  GOOGLE_CLIENT_ID: "orbe-client-id.apps.googleusercontent.com",
  GOOGLE_CLIENT_SECRET: "test-google-client-secret",
  DB: {
    prepare(sql) {
      return {
        sql,
        bind(...args) { return { sql, args, first: async () => ({ documents: 0, chunks: 0 }) }; },
        all: async () => ({ results: [] }),
      };
    },
    batch: async (statements) => statements.map(() => ({ success: true })),
  },
};
const context = { access: { getIdentity: async () => ({ email: "owner@example.com" }) } };
let originalFetch = globalThis.fetch;

function request(path, options = {}) {
  return new Request("https://dieta-hevy-proxy.example.workers.dev" + path, {
    method: options.method || "GET",
    headers: { Origin: origin, ...(options.headers || {}) },
    body: options.body,
  });
}

afterEach(() => {
  globalThis.fetch = originalFetch;
});

test("exposes only the public Google OAuth client ID to the allowed Access identity", async () => {
  const response = await worker.fetch(request("/api/drive/config"), env, context);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { clientId: env.GOOGLE_CLIENT_ID });
  assert.equal(response.headers.get("Cache-Control"), "no-store");
});

test("exchanges a one-time Google authorization code on the Worker", async () => {
  let exchangeUrl = "";
  let exchangeBody = "";
  let exchangeHeaders = {};
  globalThis.fetch = async (input, options) => {
    exchangeUrl = String(input);
    exchangeBody = String(options.body);
    exchangeHeaders = options.headers;
    return Response.json({
      access_token: "google-access-token-123456789012345",
      expires_in: 3600,
      token_type: "Bearer",
      scope: "https://www.googleapis.com/auth/drive.readonly",
    });
  };
  const response = await worker.fetch(request("/api/drive/oauth/exchange", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Requested-With": "XmlHttpRequest",
    },
    body: JSON.stringify({ code: "one-time-authorization-code-123456" }),
  }), env, context);
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.accessToken, "google-access-token-123456789012345");
  assert.equal(payload.expiresIn, 3600);
  assert.equal(payload.tokenType, "Bearer");
  assert.equal(exchangeUrl, "https://oauth2.googleapis.com/token");
  assert.match(exchangeBody, /grant_type=authorization_code/);
  assert.match(exchangeBody, /client_secret=test-google-client-secret/);
  assert.match(exchangeBody, /redirect_uri=https%3A%2F%2Fpintonela.github.io/);
  assert.equal(exchangeHeaders["Content-Type"], "application/x-www-form-urlencoded");
});

test("rejects OAuth code exchange without the popup anti-CSRF header", async () => {
  let called = false;
  globalThis.fetch = async () => { called = true; return Response.json({}); };
  const response = await worker.fetch(request("/api/drive/oauth/exchange", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code: "one-time-authorization-code-123456" }),
  }), env, context);
  assert.equal(response.status, 400);
  assert.equal(called, false);
});

test("does not exchange OAuth codes when the client secret is missing", async () => {
  let called = false;
  globalThis.fetch = async () => { called = true; return Response.json({}); };
  const response = await worker.fetch(request("/api/drive/oauth/exchange", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Requested-With": "XmlHttpRequest",
    },
    body: JSON.stringify({ code: "one-time-authorization-code-123456" }),
  }), { ...env, GOOGLE_CLIENT_SECRET: "" }, context);
  assert.equal(response.status, 503);
  assert.equal(called, false);
});

test("fails closed when the Google OAuth client ID is not configured", async () => {
  const response = await worker.fetch(request("/api/drive/config"), { ...env, GOOGLE_CLIENT_ID: "" }, context);
  assert.equal(response.status, 503);
});

test("requires an OAuth bearer token before listing Drive files", async () => {
  let called = false;
  globalThis.fetch = async () => { called = true; return Response.json({ files: [] }); };
  const response = await worker.fetch(request("/api/drive/files?folderId=abcdefghijk"), env, context);
  assert.equal(response.status, 401);
  assert.equal(called, false);
});

test("validates folder IDs before calling Google Drive", async () => {
  let called = false;
  globalThis.fetch = async () => { called = true; return Response.json({ files: [] }); };
  const response = await worker.fetch(request("/api/drive/files?folderId=bad", {
    headers: { Authorization: "Bearer 123456789012345678901234" },
  }), env, context);
  assert.equal(response.status, 400);
  assert.equal(called, false);
});

test("lists only PDFs within the selected folder and filters oversized files", async () => {
  let requestedUrl = "";
  let authorization = "";
  globalThis.fetch = async (input, options) => {
    requestedUrl = String(input);
    authorization = options.headers.Authorization;
    return Response.json({ files: [
      { id: "pdf_file_123456", name: "Livro.pdf", mimeType: "application/pdf", size: "1200", modifiedTime: "2026-12-20T10:00:00Z" },
      { id: "large_file_123456", name: "Grande.pdf", mimeType: "application/pdf", size: String(26 * 1024 * 1024) },
      { id: "doc_file_123456", name: "Documento", mimeType: "text/plain", size: "100" },
    ], nextPageToken: "next-page" });
  };
  const response = await worker.fetch(request("/api/drive/files?folderId=folder_123456", {
    headers: { Authorization: "Bearer 123456789012345678901234" },
  }), env, context);
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.files.length, 1);
  assert.equal(payload.files[0].name, "Livro.pdf");
  assert.equal(payload.nextPageToken, "next-page");
  assert.equal(authorization, "Bearer 123456789012345678901234");
  assert.match(requestedUrl, /www\.googleapis\.com\/drive\/v3\/files/);
  assert.match(requestedUrl, /application%2Fpdf/);
});

test("does not download a non-PDF or oversized Drive file", async () => {
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return Response.json({ id: "file_1234567890", mimeType: "text/plain", size: "10" });
  };
  const response = await worker.fetch(request("/api/drive/file/file_1234567890", {
    headers: { Authorization: "Bearer 123456789012345678901234" },
  }), env, context);
  assert.equal(response.status, 413);
  assert.equal(calls, 1);
});

test("streams verified PDF bytes from Drive without caching them", async () => {
  let calls = 0;
  globalThis.fetch = async (input) => {
    calls += 1;
    if (String(input).includes("alt=media")) return new Response("%PDF-1.7", { headers: { "Content-Type": "application/pdf" } });
    return Response.json({ id: "file_1234567890", mimeType: "application/pdf", size: "8" });
  };
  const response = await worker.fetch(request("/api/drive/file/file_1234567890", {
    headers: { Authorization: "Bearer 123456789012345678901234" },
  }), env, context);
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "%PDF-1.7");
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.equal(response.headers.get("Content-Type"), "application/pdf");
  assert.equal(calls, 2);
});

test("rejects malformed index payloads before writing to D1", async () => {
  let batches = 0;
  const testEnv = { ...env, DB: { ...env.DB, batch: async () => { batches += 1; } } };
  const response = await worker.fetch(request("/api/drive/index", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ document: { id: "doc_1234567890" }, chunks: ["texto"], reset: true, startIndex: 0 }),
  }), testEnv, context);
  assert.equal(response.status, 400);
  assert.equal(batches, 0);
});

test("stores bounded document chunks in the authenticated owner's D1 namespace", async () => {
  let statements = [];
  const testEnv = { ...env, DB: { ...env.DB, batch: async (value) => { statements = value; return []; } } };
  const response = await worker.fetch(request("/api/drive/index", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      document: { id: "doc_1234567890", name: "Nutrição.pdf", mimeType: "application/pdf", size: 500, modifiedTime: "2026-12-20T10:00:00Z" },
      chunks: ["Trecho de conhecimento nutricional."],
      reset: true,
      startIndex: 0,
      expectedChunks: 1,
    }),
  }), testEnv, context);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).indexed, 1);
  assert.equal(statements.length, 4);
  assert.match(statements[0].sql, /DELETE FROM orbe_nutri_chunks/);
  assert.match(statements[1].sql, /INSERT INTO orbe_nutri_documents/);
  assert.match(statements[2].sql, /INSERT OR REPLACE INTO orbe_nutri_chunks/);
  assert.match(statements[3].sql, /SET indexed_chunks/);
});

test("searches only the authenticated owner's indexed text and ranks the most relevant chunks", async () => {
  let bound = [];
  let searchSql = "";
  const testEnv = { ...env, DB: {
    prepare(sql) {
      searchSql = sql;
      return { bind(...args) { bound = args; return { all: async () => ({ results: [
        { name: "Receitas.pdf", content: "Receitas simples para o dia." },
        { name: "Treino.pdf", content: "A hipertrofia depende de estímulos progressivos." },
        { name: "Nutrição esportiva.pdf", content: "A hipertrofia e a proteína são importantes para a síntese muscular." },
      ] }) }; } };
    },
  } };
  const response = await worker.fetch(request("/api/drive/search?q=hipertrofia%20proteina"), testEnv, context);
  assert.equal(response.status, 200);
  const results = (await response.json()).results;
  assert.equal(results.length, 2);
  assert.equal(results[0].name, "Nutrição esportiva.pdf");
  assert.equal(bound.length, 9);
  assert.match(searchSql, /ORDER BY relevance_score DESC/);
  assert.match(bound[0], /hiper/);
  assert.match(bound[1], /hiper/);
  assert.match(bound[2], /prote/);
  assert.match(bound[3], /prote/);
});

test("ignores stop-word-only searches instead of scanning the whole library", async () => {
  let queried = false;
  const testEnv = { ...env, DB: { prepare() { queried = true; throw new Error("should not query"); } } };
  const response = await worker.fetch(request("/api/drive/search?q=para%20com%20uma"), testEnv, context);
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).results, []);
  assert.equal(queried, false);
});

test("preflight permits the Authorization header and POST method only from the configured origin", async () => {
  const response = await worker.fetch(request("/api/drive/index", { method: "OPTIONS" }), env, context);
  assert.equal(response.status, 204);
  assert.match(response.headers.get("Access-Control-Allow-Headers"), /Authorization/);
  assert.match(response.headers.get("Access-Control-Allow-Methods"), /POST/);
});

test("removes a stale index when a changed PDF has no extractable text", async () => {
  let statements = [];
  const testEnv = { ...env, DB: { ...env.DB, batch: async (value) => { statements = value; return []; } } };
  const response = await worker.fetch(request("/api/drive/index", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      document: { id: "doc_1234567890", name: "Digitalizado.pdf", mimeType: "application/pdf", size: 500, modifiedTime: "2026-12-21T10:00:00Z" },
      chunks: [],
      reset: true,
      startIndex: 0,
      expectedChunks: 0,
    }),
  }), testEnv, context);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).removed, true);
  assert.equal(statements.length, 2);
  assert.match(statements[0].sql, /DELETE FROM orbe_nutri_chunks/);
  assert.match(statements[1].sql, /DELETE FROM orbe_nutri_documents/);
});

test("does not expose incomplete documents as indexed", async () => {
  let sql = "";
  const testEnv = { ...env, DB: {
    prepare(value) {
      sql = value;
      return { bind() { return { all: async () => ({ results: [] }) }; } };
    },
  } };
  const response = await worker.fetch(request("/api/drive/indexed"), testEnv, context);
  assert.equal(response.status, 200);
  assert.match(sql, /indexed_chunks = expected_chunks/);
});
