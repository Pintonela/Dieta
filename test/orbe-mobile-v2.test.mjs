import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("ORBE Mobile v2 has a distinct install identity and opens the existing app in mobile mode", async () => {
  const shell = await readFile(new URL("../orbe-mobile.html", import.meta.url), "utf8");
  const manifest = JSON.parse(await readFile(new URL("../manifest-mobile.webmanifest", import.meta.url), "utf8"));
  assert.match(shell, /manifest-mobile\.webmanifest/);
  assert.match(shell, /dieta_evolu_o_recomposi_o_corporal\.html\?mobile=1/);
  assert.match(shell, /location\\.assign\\(appUrl\\)/);
  assert.doesNotMatch(shell, /<iframe/);
  assert.match(shell, /beforeinstallprompt/);
  assert.match(shell, /appinstalled/);
  assert.match(shell, /Adicionar à Tela de Início/);
  assert.equal(manifest.id, "./orbe-mobile.html");
  assert.equal(manifest.start_url, "./orbe-mobile.html");
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.orientation, "portrait-primary");
  assert.equal(manifest.short_name, "ORBE Mobile");
});

test("mobile mode is opt-in and keeps the existing application logic and data source", async () => {
  const html = await readFile(new URL("../dieta_evolu_o_recomposi_o_corporal.html", import.meta.url), "utf8");
  assert.match(html, /get\("mobile"\) === "1"/);
  assert.match(html, /setAttribute\\("href", "\.\\/manifest-mobile\\.webmanifest"\\)/);
  assert.match(html, /orbe-mobile\.css/);
  assert.match(html, /const STORAGE_KEY = 'dieta_evolucao_adensamento_v2'/);
  assert.match(html, /installNutritionEngine/);
  assert.match(html, /calculateBodyAssessment/);
  assert.match(html, /data-tab="plano"/);
  assert.match(html, /data-tab="planejamento"/);
  assert.match(html, /data-tab="progresso"/);
  assert.match(html, /data-tab="resumo"/);
});

test("mobile layer provides safe-area, touch, keyboard and reduced-motion support", async () => {
  const css = await readFile(new URL("../orbe-mobile.css", import.meta.url), "utf8");
  assert.match(css, /env\(safe-area-inset-bottom\)/);
  assert.match(css, /min-height: 48px/);
  assert.match(css, /font-size: 16px/);
  assert.match(css, /touch-action: manipulation/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(css, /100dvh/);
});

test("service worker precaches the complete mobile app shell and rotates its cache", async () => {
  const sw = await readFile(new URL("../sw.js", import.meta.url), "utf8");
  assert.match(sw, /orbe-saude-mobile-v3/);
  for (const asset of ["orbe-mobile.html", "orbe-mobile.css", "manifest-mobile.webmanifest", "dieta_evolu_o_recomposi_o_corporal.html"]) {
    assert.ok(sw.includes(asset), `missing precached asset: ${asset}`);
  }
});
