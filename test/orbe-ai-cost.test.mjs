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
