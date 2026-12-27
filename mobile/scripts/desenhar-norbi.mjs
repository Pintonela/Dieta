// Mostra o Norbi em todas as emoções: node scripts/desenhar-norbi.mjs
import { writeFileSync } from 'node:fs';
import { createServer } from 'node:http';

import { drawFace, drawLogo, drawNorbi, drawSilhouette, SCENES } from '../src/domain/norbi-art.ts';

const BACKGROUND = ['#5f3dae', '#472a88'];
let count = 0;
const draw = (options, size) => `<div style="width:${size}px;height:${size}px">${drawNorbi({ ...options, id: `d${count++}` })}</div>`;
const icon = (size, radius, background = BACKGROUND) => `<div style="width:${size}px;height:${size}px;border-radius:${radius}px;overflow:hidden">${drawLogo({ background, id: `d${count++}` })}</div>`;
const MOODS = ['oi', 'forte', 'festa', 'fogo', 'duvida', 'dorme', 'bravo', 'gelado'];
writeFileSync(new URL('../../docs/icone/bichinho.html', import.meta.url), `<!DOCTYPE html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Norbi, o panda guerreiro</title><style>body{font:16px system-ui;margin:16px;background:#f3eef8;color:#1a1226}h1{font-size:22px;margin:0 0 8px}h2{font-size:17px;margin:0 0 6px}main,.s{display:flex;flex-wrap:wrap;gap:12px;align-items:center}section{background:#fff;border-radius:18px;padding:12px;margin-bottom:12px}svg{display:block}</style><h1>Norbi, o panda guerreiro da saúde</h1><main>${MOODS.map((mood) => `<section>${draw({ mood }, 220)}</section>`).join('')}</main><section><h2>Só o rosto</h2><div class="s">${MOODS.map((mood) => `<div style="width:64px">${drawFace({ mood, id: `d${count++}` })}</div>`).join('')}</div></section><section><h2>Cenas das telas</h2>${SCENES.map((scene) => `<div class="s">${draw({ scene }, 200)}<div style="background:#0d0914;padding:8px">${draw({ scene }, 104)}</div></div>`).join('')}</section><section><h2>Ícone</h2><div class="s">${icon(150, 34)}${icon(72, 36)}${icon(48, 11)}${icon(28, 6)}</div></section></html>`);
console.log('docs/icone/bichinho.html');

// Com --icones, abre http://localhost:8099 uma vez no navegador: a página converte os desenhos em PNG e o script grava em assets/images.
if (process.argv.includes('--icones')) {
  // No ícone adaptável o Android corta as bordas: a marca fica nos dois terços do meio.
  const face = drawLogo({ background: BACKGROUND });
  // [desenho, tamanho, pasta]. O foreground é o da abertura do app.
  const files = {
    'norbi-icon': [face, 1024, 'assets/images'], 'norbi-rosto': [drawLogo({ span: 750 }), 1024, 'assets/images'], 'norbi-foreground': [drawLogo({ span: 750 }), 1024, 'assets/images'],
    'norbi-cor-unica': [drawSilhouette(750), 1024, 'assets/images'], 'norbi-lembrete': [drawSilhouette(370), 192, 'assets/images'],
    'norbi-n-180': [face, 180, 'public'], 'norbi-n-192': [face, 192, 'public'], 'norbi-n-512': [face, 512, 'public'],
  };
  const drawings = JSON.stringify(Object.fromEntries(Object.entries(files).map(([name, [svg, size]]) => [name, { size, svg: svg.replace('<svg ', `<svg width="${size}" height="${size}" `) }])));
  const page = `<!DOCTYPE html><meta charset="utf-8"><title>Ícones</title><p>Gerando…</p><script type="module">for (const [name, { svg, size }] of Object.entries(${drawings})) { const image = new Image(); image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); await image.decode(); const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size }); canvas.getContext('2d').drawImage(image, 0, 0); await fetch('/' + name, { method: 'POST', body: await new Promise((done) => canvas.toBlob(done)) }); } document.querySelector('p').textContent = 'Pronto';</script>`;
  const left = new Set(Object.keys(files));
  const server = createServer(async (request, response) => {
    const name = request.url.slice(1);
    if (request.method !== 'POST' || !left.has(name)) return response.setHeader('Content-Type', 'text/html').end(page);
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    writeFileSync(new URL(`../${files[name][2]}/${name}.png`, import.meta.url), Buffer.concat(chunks));
    console.log(`${name}.png`);
    left.delete(name);
    response.end();
    if (!left.size) setTimeout(() => process.exit(), 500);
  }).listen(8099, '127.0.0.1');
  setTimeout(() => server.close(() => process.exit(1)), 120_000).unref();
}
