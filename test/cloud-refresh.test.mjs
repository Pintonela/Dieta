import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../dieta_evolu_o_recomposi_o_corporal.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const slice = (from, to) => {
  const start = html.indexOf(from);
  const end = html.indexOf(to, start);
  assert.ok(start >= 0 && end > start, `trecho não encontrado: ${from}`);
  return html.slice(start, end);
};
const source = slice('    function restoreCloudState(', '    function hevyDateKey(');

/** Simula um navegador aberto sobre uma nuvem compartilhada. */
function openBrowser(cloud, storage, { hadLocal = true } = {}) {
  const status = [];
  const element = { classList: { add() {}, remove() {}, toggle() {} } };
  const factory = new Function('cloud', 'storage', 'hadLocalStateAtLoad', 'status', 'document', 'window', `
    const STORAGE_KEY = 'estado';
    const STATE_WORKER_URL = 'https://exemplo.test/api/state';
    let state = JSON.parse(storage.get(STORAGE_KEY) ?? '{"checks":{}}');
    const cloudSync = { version: 0, initialized: false, syncing: false, timer: null, conflict: null, restoring: false };
    const localStorage = { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) };
    const normalizeState = value => JSON.parse(JSON.stringify(value));
    const setCloudSyncStatus = message => status.push(message);
    const showToast = () => {};
    const renderStateAfterCloudRestore = () => {};
    const scheduleCloudSync = () => {};
    const reply = (code, body) => ({ status: code, ok: code < 300, json: async () => JSON.parse(JSON.stringify(body)) });
    const fetchCloudState = async (options = {}) => {
      if (options.method !== 'PUT') return reply(200, cloud);
      const sent = JSON.parse(options.body);
      if (sent.version !== cloud.version) return reply(409, cloud);
      cloud.state = sent.state; cloud.version++;
      return reply(200, cloud);
    };
    ${source}
    return {
      init: initializeCloudSync, sync: syncCloudState, refresh: refreshFromCloudIfUnchanged, cloudSync,
      get state() { return state; },
      edit(key) { state.checks[key] = true; localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
    };`);
  return Object.assign(factory(cloud, storage, hadLocal, status, { getElementById: () => element }, {}), { status });
}
const phoneWrites = (cloud, key) => { cloud.state = { checks: { ...cloud.state.checks, [key]: true } }; cloud.version++; };

test('sem mudança local, abre com o que o celular gravou e não pede escolha', async () => {
  const cloud = { state: { checks: { a: true } }, version: 3 };
  const storage = new Map([['estado', JSON.stringify(cloud.state)]]);
  await openBrowser(cloud, storage).init();
  phoneWrites(cloud, 'celular');
  const again = openBrowser(cloud, storage);
  await again.init();
  assert.equal(again.cloudSync.conflict, null);
  assert.equal(again.state.checks.celular, true);
});

test('com mudança local não enviada, continua pedindo a escolha', async () => {
  const cloud = { state: { checks: { a: true } }, version: 3 };
  const storage = new Map([['estado', JSON.stringify(cloud.state)]]);
  const first = openBrowser(cloud, storage);
  await first.init();
  first.edit('offline');
  phoneWrites(cloud, 'celular');
  const again = openBrowser(cloud, storage);
  await again.init();
  assert.equal(again.cloudSync.conflict.version, 4);
  assert.equal(again.state.checks.offline, true);
  assert.equal(again.state.checks.celular, undefined);
});

test('sem marca anterior, uma diferença ainda é conflito', async () => {
  const cloud = { state: { checks: { nuvem: true } }, version: 3 };
  const browser = openBrowser(cloud, new Map([['estado', '{"checks":{"local":true}}']]));
  await browser.init();
  assert.ok(browser.cloudSync.conflict);
});

test('tela aberta recebe o que veio do celular e a próxima gravação não conflita', async () => {
  const cloud = { state: { checks: {} }, version: 1 };
  const browser = openBrowser(cloud, new Map([['estado', '{"checks":{}}']]));
  await browser.init();
  phoneWrites(cloud, 'celular');
  await browser.refresh();
  browser.edit('site');
  await browser.sync();
  assert.equal(browser.cloudSync.conflict, null);
  assert.deepEqual(cloud.state.checks, { celular: true, site: true });
});

test('tela aberta com mudança pendente não é substituída', async () => {
  const cloud = { state: { checks: {} }, version: 1 };
  const browser = openBrowser(cloud, new Map([['estado', '{"checks":{}}']]));
  await browser.init();
  browser.edit('site');
  phoneWrites(cloud, 'celular');
  await browser.refresh();
  assert.equal(browser.state.checks.site, true);
  assert.equal(browser.state.checks.celular, undefined);
});

// O motor nutricional refaz as contas ao abrir o site: 45 * (60 / 45) e 60 diferem na última casa.
const noisy = 59.99999999999999;

test('diferença de arredondamento não é mudança local nem conflito', async () => {
  const cloud = { state: { kcal: noisy, checks: {} }, version: 3 };
  const storage = new Map([['estado', JSON.stringify(cloud.state)]]);
  await openBrowser(cloud, storage).init();
  storage.set('estado', JSON.stringify({ kcal: 60, checks: {} }));
  const reopened = openBrowser(cloud, storage);
  await reopened.init();
  assert.equal(reopened.cloudSync.conflict, null);
  phoneWrites(cloud, 'celular');
  storage.set('estado', JSON.stringify({ kcal: 60, checks: {} }));
  const updated = openBrowser(cloud, storage);
  await updated.init();
  assert.equal(updated.cloudSync.conflict, null);
});

test('edição real e números inteiros longos continuam sendo mudança', async () => {
  for (const [before, after] of [[60.5, 60.6], [1798064632125, 1798064632126]]) {
    const cloud = { state: { valor: before, checks: {} }, version: 3 };
    const storage = new Map([['estado', JSON.stringify(cloud.state)]]);
    await openBrowser(cloud, storage).init();
    storage.set('estado', JSON.stringify({ valor: after, checks: {} }));
    phoneWrites(cloud, 'celular');
    const again = openBrowser(cloud, storage);
    await again.init();
    assert.ok(again.cloudSync.conflict);
  }
});

test('aceita a marca gravada pela versão anterior do site', async () => {
  const cloud = { state: { kcal: noisy, checks: {} }, version: 3 };
  const storage = new Map([['estado', JSON.stringify(cloud.state)]]);
  const fingerprint = new Function('normalizeState', slice('    function cloudStateFingerprint(', '    function markCloudSynced(') + 'return cloudStateFingerprint;')(value => value);
  storage.set('dieta_nuvem_ultima_sincronizacao_v1', fingerprint(null, JSON.stringify(cloud.state)));
  phoneWrites(cloud, 'celular');
  const browser = openBrowser(cloud, storage);
  await browser.init();
  assert.equal(browser.cloudSync.conflict, null);
  assert.equal(browser.state.checks.celular, true);
});
