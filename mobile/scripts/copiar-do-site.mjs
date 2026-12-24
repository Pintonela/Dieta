/**
 * Copia do site o que o app reaproveita sem mudar: motor nutricional, pontuação, avaliação e tabelas de alimentos.
 * Rode `node scripts/copiar-do-site.mjs` quando um deles mudar; `npm test` acusa se as cópias ficarem diferentes.
 */
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../../', import.meta.url);
const domain = new URL('../src/domain/', import.meta.url);
for (const [from, to] of [['nutrition-engine.js', 'nutrition-engine.mjs'], ['scoring.mjs', 'scoring.mjs'], ['body-assessment-engine.mjs', 'body-assessment-engine.mjs'], ['orbe-nutri-ai-core.mjs', 'nutri-core.mjs']]) {
  copyFileSync(new URL(from, root), new URL(to, domain));
}
const html = readFileSync(new URL('dieta_evolu_o_recomposi_o_corporal.html', root), 'utf8').replace(/\r\n/g, '\n');
const tables = html.match(/const TACO_FOODS = \{[\s\S]*?const USDA_FOODS = \{[\s\S]*?\n    \};/)[0];
writeFileSync(new URL('food-tables.mjs', domain), `/** Copiado do site por scripts/copiar-do-site.mjs: TACO, TBCA, USDA e rótulos, por 100 g. Não edite aqui. */
${tables.replace(/^ {4}/gm, '').replace(/^const /gm, 'export const ')}
`);
