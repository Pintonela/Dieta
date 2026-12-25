/** Nomes em `web: '…'` de todo o código. */
export function iconsIn(folder, readdirSync, readFileSync) {
  const names = new Set();
  for (const file of readdirSync(folder, { recursive: true })) {
    if (!/\.tsx?$/.test(file)) continue;
    for (const [, name] of readFileSync(new URL(file.replaceAll('\\', '/').split('/').map(encodeURIComponent).join('/'), folder), 'utf8').matchAll(/\bweb: '([a-z0-9_]+)'/g)) names.add(name);
  }
  return [...names].sort();
}
