import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("AI retrieval caches are bounded, short-lived for private library results, and session-only", async () => {
  const assistant = await readFile(new URL("../orbe-nutri-ai.js", import.meta.url), "utf8");
  assert.match(assistant, /const LIBRARY_CACHE_TTL_MS = 5 \* 60 \* 1000/);
  assert.match(assistant, /const LITERATURE_CACHE_TTL_MS = 12 \* 60 \* 60 \* 1000/);
  assert.match(assistant, /const MAX_RETRIEVAL_CACHE_ENTRIES = 32/);
  assert.match(assistant, /readRetrievalCache\(librarySearchCache, cacheKey\)/);
  assert.match(assistant, /writeRetrievalCache\(librarySearchCache, cacheKey, ranked, LIBRARY_CACHE_TTL_MS\)/);
  assert.match(assistant, /readRetrievalCache\(literatureSearchCache, normalized\)/);
  assert.match(assistant, /writeRetrievalCache\(literatureSearchCache, normalized, studies, LITERATURE_CACHE_TTL_MS\)/);
  assert.doesNotMatch(assistant, /localStorage\.(?:setItem|getItem).*?(?:librarySearchCache|literatureSearchCache)/s);
});

test("semantic auditor caps output and exposes usage telemetry without retaining responses", async () => {
  const auditor = await readFile(new URL("../.github/scripts/orbe-ai-audit.mjs", import.meta.url), "utf8");
  assert.match(auditor, /store: false/);
  assert.match(auditor, /reasoning: \{ effort: "low" \}/);
  assert.match(auditor, /max_output_tokens: 6000/);
  assert.match(auditor, /maxItems: 10/);
  assert.match(auditor, /payload\.usage\?\.input_tokens/);
  assert.match(auditor, /payload\.usage\?\.output_tokens/);
  assert.match(auditor, /payload\.usage\?\.total_tokens/);
  assert.match(auditor, /ORBE Auditor token usage/);
  const workflow = await readFile(new URL("../.github/workflows/orbe-ai-audit.yml", import.meta.url), "utf8");
  assert.match(workflow, /github\.event\.pull_request\.number \|\| github\.event\.inputs\.pr_number \|\| github\.run_id/);
  assert.match(workflow, /PR_NUMBER: \$\{\{ github\.event\.pull_request\.number \|\| github\.event\.inputs\.pr_number \}\}/);
  assert.doesNotMatch(workflow, /\|\| inputs\.pr_number/);
});
