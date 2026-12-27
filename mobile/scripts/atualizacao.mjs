/** Descrição da atualização no formato do expo-updates. Sem acesso a arquivos, para poder ser testada. */
import { createHash } from 'node:crypto';

/** Arquivos públicos do Android na Cloudflare (hevy-worker/downloads), fora do login do Norbi. */
export const DOWNLOADS = 'https://baixar.appnorbi.com.br';
export const manifestName = (runtime) => `android-${runtime}.json`;

const sha256 = (bytes) => createHash('sha256').update(bytes);
const TYPES = { png: 'image/png', ttf: 'font/ttf', wav: 'audio/wav', jpg: 'image/jpeg', hbc: 'application/javascript' };

/** `files`: [{ key, ext, bytes }], com o código do app em `launch`. `live`: a descrição que está no ar.
 * Conteúdo igual ao do ar mantém id e data, para ninguém baixar à toa. Qualquer outro ganha um id novo, mesmo que já tenha sido publicado antes:
 * o celular guarda a data da primeira vez que viu um id e ignoraria a volta a uma versão antiga. */
export function buildManifest({ launch, files, runtime, createdAt, config, live = null }) {
  const describe = ({ key, ext, bytes }) => ({
    key, hash: sha256(bytes).digest('base64url'), contentType: TYPES[ext] ?? 'application/octet-stream', fileExtension: `.${ext}`, url: `${DOWNLOADS}/${key}.${ext}`,
  });
  const launchAsset = describe(launch);
  const assets = files.map(describe);
  const contentOf = (manifest) => JSON.stringify([manifest?.runtimeVersion, manifest?.launchAsset?.hash, (manifest?.assets ?? []).map(({ hash }) => hash).sort()]);
  const content = contentOf({ runtimeVersion: runtime, launchAsset, assets });
  const same = Boolean(live?.id && live.createdAt) && contentOf(live) === content;
  const id = sha256(`${content} ${createdAt}`).digest('hex');
  return {
    id: same ? live.id : `${id.slice(0, 8)}-${id.slice(8, 12)}-4${id.slice(13, 16)}-8${id.slice(17, 20)}-${id.slice(20, 32)}`,
    createdAt: same ? live.createdAt : createdAt, runtimeVersion: runtime, launchAsset, assets, metadata: {}, extra: { expoClient: config },
  };
}

/** Peças nativas diferentes das que estão no app instalado: a atualização poderia travar. */
export const nativeChanges = (kept, found) =>
  [...new Set([...Object.keys(kept), ...Object.keys(found)])].filter((name) => kept[name] !== found[name])
    .map((name) => `${name}: no app ${kept[name] ?? 'não existe'}, aqui ${found[name] ?? 'não existe'}`);
