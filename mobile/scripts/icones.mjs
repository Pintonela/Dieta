/** Fonte só com os ícones que o Norbi usa no navegador: a original tem milhares e pesa quase 1 MB. Ícone novo? Rode `npm run icones`. */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import subsetFont from 'subset-font';

import { iconsIn } from './icones-usados.mjs';

const require = createRequire(import.meta.url);
const root = new URL('..', import.meta.url);
const codes = JSON.parse(readFileSync(new URL('node_modules/expo-symbols/build/android/symbols.json', root), 'utf8'));
const names = iconsIn(new URL('src/', root), readdirSync, readFileSync);
const unknown = names.filter((name) => !codes[name]);
if (unknown.length) throw new Error(`Ícone que não existe: ${unknown.join(', ')}`);
const font = readFileSync(require.resolve('@expo-google-fonts/material-symbols/400Regular/MaterialSymbols_400Regular.ttf'));
const small = await subsetFont(font, String.fromCodePoint(...names.map((name) => codes[name])), { targetFormat: 'sfnt', noLayoutClosure: true });
writeFileSync(new URL('assets/fonts/norbi-icones.ttf', root), small);
writeFileSync(new URL('assets/fonts/norbi-icones.json', root), `${JSON.stringify(names)}\n`);
writeFileSync(new URL('assets/fonts/norbi-icones-codigos.json', root), `${JSON.stringify(Object.fromEntries(names.map((name) => [name, codes[name]])))}\n`);
console.log(`${names.length} ícones, ${Math.round(small.length / 1024)} KB`);
