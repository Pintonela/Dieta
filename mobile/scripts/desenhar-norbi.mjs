// Mostra o Norbi em todas as fases e humores: node scripts/desenhar-norbi.mjs
import { writeFileSync } from 'node:fs';
import { createServer } from 'node:http';

import { drawNorbi, SCENES } from '../src/domain/norbi-art.ts';

const BACKGROUND = '#fbe3b4';
let count = 0;
const draw = (options, size) => `<div style="width:${size}px;height:${size}px">${drawNorbi({ ...options, id: `d${count++}` })}</div>`;
const icon = (size, radius, background = BACKGROUND) => `<div style="width:${size}px;height:${size}px;border-radius:${radius}px;overflow:hidden">${drawNorbi({ mood: 'forte', stage: 4, close: true, background, id: `d${count++}` })}</div>`;
const names = ['Magrinho', 'Gordinho', 'Fortinho', 'Guerreiro'];
writeFileSync(new URL('../../docs/icone/bichinho.html', import.meta.url), `<!DOCTYPE html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Norbi, o panda guerreiro</title><style>body{font:16px system-ui;margin:16px;background:#f3eef8;color:#1a1226}h1{font-size:22px;margin:0 0 8px}h2{font-size:17px;margin:0 0 6px}main,.s{display:flex;flex-wrap:wrap;gap:12px;align-items:center}section{background:#fff;border-radius:18px;padding:12px;margin-bottom:12px}svg{display:block}</style><h1>Norbi, o panda guerreiro da saúde</h1><main>${names.map((name, index) => `<section><h2>${index + 1}. ${name}</h2>${draw({ stage: index + 1 }, 310)}</section>`).join('')}</main><section><h2>Humores</h2><div class="s">${['oi', 'forte', 'festa', 'fogo', 'duvida', 'dorme', 'bravo', 'gelado'].map((mood) => draw({ mood, stage: 4, close: true }, 92)).join('')}</div></section><section><h2>Cenas das telas</h2>${SCENES.map((scene) => `<div class="s">${[1, 2, 3, 4].map((stage) => draw({ scene, stage }, 200)).join('')}<div style="background:#0d0914;padding:8px">${draw({ scene }, 104)}</div></div>`).join('')}</section><section><h2>Ícone</h2><div class="s">${icon(150, 34)}${icon(72, 36)}${icon(72, 16, '#5b3f8c')}${icon(48, 11)}${icon(28, 6)}</div></section></html>`);
console.log('docs/icone/bichinho.html');

// Com --icones, abre http://localhost:8099 uma vez no navegador: a página converte os desenhos em PNG e o script grava em assets/images.
if (process.argv.includes('--icones')) {
  const art = { mood: 'forte', stage: 4, close: true };
  // No ícone adaptável o Android corta as bordas: o miolo de 180 ocupa dois terços do quadro.
  const files = { 'norbi-icon': { ...art, background: BACKGROUND }, 'norbi-foreground': { ...art, box: '5 -45 270 270' } };
  const drawings = JSON.stringify(Object.fromEntries(Object.entries(files).map(([name, options]) => [name, drawNorbi(options).replace('<svg ', '<svg width="1024" height="1024" ')])));
  const page = `<!DOCTYPE html><meta charset="utf-8"><title>Ícones</title><p>Gerando…</p><script type="module">for (const [name, svg] of Object.entries(${drawings})) { const image = new Image(); image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); await image.decode(); const canvas = Object.assign(document.createElement('canvas'), { width: 1024, height: 1024 }); canvas.getContext('2d').drawImage(image, 0, 0); await fetch('/' + name, { method: 'POST', body: await new Promise((done) => canvas.toBlob(done)) }); } document.querySelector('p').textContent = 'Pronto';</script>`;
  const left = new Set(Object.keys(files));
  const server = createServer(async (request, response) => {
    const name = request.url.slice(1);
    if (request.method !== 'POST' || !left.has(name)) return response.setHeader('Content-Type', 'text/html').end(page);
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    writeFileSync(new URL(`../assets/images/${name}.png`, import.meta.url), Buffer.concat(chunks));
    console.log(`${name}.png`);
    left.delete(name);
    response.end();
    if (!left.size) setTimeout(() => process.exit(), 500);
  }).listen(8099, '127.0.0.1');
  setTimeout(() => server.close(() => process.exit(1)), 120_000).unref();
}
