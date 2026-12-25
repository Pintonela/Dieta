/** Descrição da atualização no formato do expo-updates. Sem acesso a arquivos, para poder ser testada. */
import { createHash } from 'node:crypto';

/** Área de downloads do projeto no GitHub: pública, sem custo e fora do login da Cloudflare. */
export const DOWNLOADS = 'https://github.com/Pintonela/Dieta/releases/download/norbi-app';
export const manifestName = (runtime) => `android-${runtime}.json`;

const sha256 = (bytes) => createHash('sha256').update(bytes);
const TYPES = { png: 'image/png', ttf: 'font/ttf', wav: 'audio/wav', jpg: 'image/jpeg', hbc: 'application/javascript' };

/** `files`: [{ key, ext, bytes }], com o código do app em `launch`. O mesmo conteúdo dá sempre o mesmo id. */
export function buildManifest({ launch, files, runtime, createdAt, config }) {
  const describe = ({ key, ext, bytes }) => ({
    key, hash: sha256(bytes).digest('base64url'), contentType: TYPES[ext] ?? 'application/octet-stream', fileExtension: `.${ext}`, url: `${DOWNLOADS}/${key}.${ext}`,
  });
  const launchAsset = describe(launch);
  const assets = files.map(describe);
  const id = sha256(JSON.stringify([runtime, launchAsset.hash, assets.map(({ hash }) => hash).sort()])).digest('hex');
  return {
    id: `${id.slice(0, 8)}-${id.slice(8, 12)}-4${id.slice(13, 16)}-8${id.slice(17, 20)}-${id.slice(20, 32)}`,
    createdAt, runtimeVersion: runtime, launchAsset, assets, metadata: {}, extra: { expoClient: config },
  };
}

/** Peças nativas diferentes das que estão no app instalado: a atualização poderia travar. */
export const nativeChanges = (kept, found) =>
  [...new Set([...Object.keys(kept), ...Object.keys(found)])].filter((name) => kept[name] !== found[name])
    .map((name) => `${name}: no app ${kept[name] ?? 'não existe'}, aqui ${found[name] ?? 'não existe'}`);
