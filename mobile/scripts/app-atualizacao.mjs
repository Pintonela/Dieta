/**
 * Atualização do app Android por dentro dele.
 *   node scripts/app-atualizacao.mjs nativo   anota as peças nativas: rode ao gerar um APK novo, depois de subir `runtimeVersion` no app.json
 *   node scripts/app-atualizacao.mjs fixas    mostra as versões que o APK usa, para instalar iguais
 *   node scripts/app-atualizacao.mjs montar   gera a pasta dist-app, pronta para a área de downloads
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildManifest, DOWNLOADS, manifestName, nativeChanges } from './atualizacao.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (...path) => JSON.parse(readFileSync(join(root, ...path), 'utf8'));
const { runtimeVersion: runtime, plugins, android } = read('app.json').expo;
const settings = { plugins, permissions: android.permissions };

/** Tudo que tem código Android: só muda com um APK novo. */
function nativeModules() {
  const base = join(root, 'node_modules');
  const names = readdirSync(base).flatMap((name) => (name.startsWith('@') ? readdirSync(join(base, name)).map((inner) => `${name}/${inner}`) : name.startsWith('.') ? [] : [name]));
  return Object.fromEntries(names.filter((name) => name === 'react-native' || ['android/build.gradle', 'android/build.gradle.kts'].some((file) => existsSync(join(base, name, file))))
    .sort().map((name) => [name, read('node_modules', name, 'package.json').version]));
}

const [command] = process.argv.slice(2);
if (command === 'nativo') {
  const modules = nativeModules();
  writeFileSync(join(root, 'nativo.json'), `${JSON.stringify({ runtime, config: settings, modules }, null, 2)}\n`);
  console.log(`Versão nativa ${runtime}: ${Object.keys(modules).length} peças.`);
} else if (command === 'fixas') {
  console.log(Object.entries(read('nativo.json').modules).map(([name, version]) => `${name}@${version}`).join(' '));
} else if (command === 'montar') {
  const kept = read('nativo.json');
  const problems = [...(kept.runtime === runtime ? [] : [`runtimeVersion ${runtime} no app.json e ${kept.runtime} no nativo.json`]), ...(JSON.stringify(kept.config) === JSON.stringify(settings) ? [] : ['plugins ou permissões mudaram no app.json']), ...nativeChanges(kept.modules, nativeModules())];
  if (problems.length) throw new Error(`Esta mudança precisa de um APK novo:\n${problems.join('\n')}`);
  const expo = (...args) => execFileSync(process.execPath, [join(root, 'node_modules/expo/bin/cli'), ...args], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
  const [built, out] = [join(root, 'dist-app-bruto'), join(root, 'dist-app')];
  for (const folder of [built, out]) rmSync(folder, { recursive: true, force: true });
  expo('export', '--platform', 'android', '--output-dir', 'dist-app-bruto');
  const { bundle, assets } = JSON.parse(readFileSync(join(built, 'metadata.json'), 'utf8')).fileMetadata.android;
  const fileOf = (path, ext) => {
    const from = join(built, ...path.split(/[\\/]/));
    const key = path.split(/[\\/]/).at(-1).replace(/\.hbc$/, '');
    return { key, ext, from, bytes: readFileSync(from) };
  };
  const launch = fileOf(bundle, 'hbc');
  const files = [...new Map(assets.map(({ path, ext }) => [path, fileOf(path, ext)])).values()];
  const config = JSON.parse(expo('config', '--type', 'public', '--json'));
  // Sem resposta, vale como conteúdo novo: no pior caso, o celular confere uma atualização igual.
  const live = await fetch(`${DOWNLOADS}/${manifestName(runtime)}`, { signal: AbortSignal.timeout(15_000) }).then((answer) => (answer.ok ? answer.json() : null)).catch(() => null);
  mkdirSync(out);
  for (const { key, ext, from } of [launch, ...files]) copyFileSync(from, join(out, `${key}.${ext}`));
  writeFileSync(join(out, manifestName(runtime)), JSON.stringify(buildManifest({ launch, files, runtime, createdAt: new Date().toISOString(), config, live })));
  // Para um app antigo saber que só um APK novo traz as novidades.
  writeFileSync(join(out, 'versao.json'), JSON.stringify({ runtime, version: config.version }));
  rmSync(built, { recursive: true, force: true });
  console.log(`dist-app: ${files.length + 1} arquivos para a versão nativa ${runtime}.`);
} else throw new Error('Use nativo, fixas ou montar.');
