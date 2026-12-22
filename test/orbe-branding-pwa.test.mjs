import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../dieta_evolu_o_recomposi_o_corporal.html', import.meta.url), 'utf8');
const manifest = JSON.parse(readFileSync(new URL('../manifest.webmanifest', import.meta.url), 'utf8'));
const worker = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
const icon = readFileSync(new URL('../assets/orbe-icon.svg', import.meta.url), 'utf8');
const rasterIcon = readFileSync(new URL('../assets/orbe-icon-192.png', import.meta.url));

test('ORBE branding is reflected in browser metadata and the app header', () => {
  assert.match(html, /<title>ORBE Saúde/);
  assert.match(html, /ORBE <span class="orbe-brand-accent">SAÚDE<\/span>/);
  assert.match(html, /name="theme-color" content="#17121f"/);
  assert.match(html, /rel="manifest" href="\.\/manifest\.webmanifest"/);
});

test('installable app manifest declares standalone display and app icons', () => {
  assert.equal(manifest.name.startsWith('ORBE Saúde'), true);
  assert.equal(manifest.short_name, 'ORBE Saúde');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, './dieta_evolu_o_recomposi_o_corporal.html');
  assert.ok(manifest.icons.some(icon => icon.sizes === '192x192'));
  assert.ok(manifest.icons.some(icon => icon.sizes === 'any' && icon.type === 'image/svg+xml'));
  assert.match(icon, /<svg[\s\S]*viewBox="0 0 512 512"/);
  assert.ok(rasterIcon.byteLength > 1000);
});

test('service worker caches the app shell and does not cache API requests', () => {
  assert.match(html, /navigator\.serviceWorker\.register\('\.\/sw\.js'\)/);
  assert.match(worker, /cache\.addAll\(\[APP_ENTRY/);
  assert.match(worker, /orbe-icon-192\.png/);
  assert.match(worker, /url\.pathname\.includes\('\/api\/'\)/);
  assert.match(worker, /request\.mode === 'navigate'/);
});

test('existing app sections and data storage key remain intact', () => {
  for (const id of ['tab-plano', 'tab-planejamento', 'tab-progresso', 'tab-resumo', 'daySelector', 'mealsContainer']) {
    assert.ok(html.includes(`id="${id}"`), `missing existing app element: ${id}`);
  }
  assert.match(html, /dieta_evolucao_adensamento_v2/);
});
