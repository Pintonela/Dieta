/**
 * O desenho do Norbi: um panda que é a própria laranja, com duas folhas, faixa e capa de guerreiro.
 * A laranja fala de alimentação; a faixa, de treino.
 * É só texto SVG, para a tela, o ícone e os testes usarem o mesmo desenho.
 */
/** `oi` recebe, `forte` treina, `festa` comemora, `duvida` pergunta ou avisa, `dorme` espera, `fogo` está em ofensiva, `bravo` e `gelado` sentem falta da pessoa. */
export type Mood = 'oi' | 'forte' | 'festa' | 'fogo' | 'duvida' | 'dorme' | 'bravo' | 'gelado';
/** Cena de cada tela: cardio na bicicleta, agachamento, bíceps, comida e gráfico da evolução. */
export type Scene = 'bike' | 'agacho' | 'rosca' | 'prato' | 'grafico';
export const SCENES: Scene[] = ['bike', 'agacho', 'rosca', 'prato', 'grafico'];

const INK = '#1d1330';
const SOFT = '#54417a';
const GOLD = '#ffd98a';
type Skin = { light: string; dark: string; band: string };
const NORMAL: Skin = { light: '#ffb743', dark: '#f47d1c', band: '#ef4d66' };
/** A cor muda junto: o humor precisa ser visto de longe e em tamanho pequeno. */
const SKINS: Partial<Record<Mood, Skin>> = {
  fogo: { light: '#ffd14a', dark: '#f0601a', band: '#e23a55' },
  bravo: { light: '#ff7a55', dark: '#d63a2a', band: '#8f1f3c' },
  gelado: { light: '#d3f0fc', dark: '#7dbbe0', band: '#ef4d66' },
};
type Pose = 'aceno' | 'cintura' | 'caido' | 'forca';
type Shape = { shoulder: number; belly: number; hip: number; arm: number; leg: number; cape: number; head: number; headY: number };
/** Um corpo só, para sempre: o que muda é a emoção. Assim ninguém se compara com ele. */
const SHAPE: Shape = { shoulder: 43, belly: 45, hip: 40, arm: 25, leg: 30, cape: 78, head: 1.16, headY: 93 };

const line = (width: number, color = INK) => `stroke="${color}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"`;
const open = (d: string, width: number, color = INK) => `<path d="${d}" fill="none" ${line(width, color)}/>`;
const n = (value: number) => String(Math.round(value * 10) / 10);
const sides = (draw: (side: -1 | 1) => string) => draw(-1) + draw(1);

/** Chamas da ofensiva, atrás da cabeça. */
const FLAME = 'M60 112C20 112 -2 88 2 62C4 52 9 47 10 38C16 44 18 49 18 54C18 34 26 16 40 2C40 12 44 16 49 14C52 4 58 -6 68 -14C67 -2 73 4 80 6C84 2 85 -3 85 -8C98 4 103 22 102 38C106 35 108 30 108 24C118 38 120 52 119 64C118 90 98 112 60 112Z';
const FLAMES = `<path d="${FLAME}" fill="#e8402a"/><g transform="translate(60 86) scale(0.9) translate(-60 -86)"><path d="${FLAME}" fill="#ffd23f"/></g>`;
const HEAD = '<ellipse cx="60" cy="68" rx="51" ry="46"/>';
const LEAVES = '<g transform="translate(60 23) scale(0.92) translate(-60 -22)"><path d="M60 25Q35 23 33 -1Q59 -3 61 21Z" fill="#46bd74"/><path d="M60 25Q61 -1 87 -3Q86 23 60 25Z" fill="#8fe8a5"/></g>';
const KNOT = 'M100 52Q111 47 119 38Q121 48 115 56Q121 60 123 67Q111 69 101 63Z';

/** O branco dos olhos fica dentro das manchas do panda; é ele que mostra a emoção. */
function eyes(mood: Mood) {
  if (mood === 'festa') return open('M32 74Q40.500 62 49 74M71 74Q79.500 62 88 74', 4.6, '#ffffff');
  if (mood === 'dorme') return open('M32 70Q40.500 80 49 70M71 70Q79.500 80 88 70', 4.4, '#ffffff');
  const shift = mood === 'duvida' ? 4 : 2;
  const up = mood === 'duvida' ? 64 : 67;
  // A pálpebra desce para o lado do nariz: decidido na força, bravo quando desce mais.
  const lid = mood === 'bravo' ? [0.5, 1.75] : mood === 'forte' || mood === 'fogo' ? [0.4, 1.35] : null;
  return sides((side) => {
    const x = 60 + side * 18.5 + shift;
    const size = mood === 'gelado' ? 5 : mood === 'duvida' && side < 0 ? 5 : lid ? 7.4 : 6;
    const edge = (angle: number, to: number) => `${n(x + to * size * Math.sin(angle))} ${n(up - size * Math.cos(angle))}`;
    const white = lid ? `<path d="M${edge(lid[0], side)}A${size} ${size} 0 1 ${side > 0 ? 1 : 0} ${edge(lid[1], -side)}Z" fill="#fff"/>` : `<circle cx="${x}" cy="${up}" r="${size}" fill="#fff"/>`;
    return `${white}<circle cx="${60 + side * 18.5 - 3}" cy="75.500" r="2.300" fill="#fff" opacity="0.85"/>`;
  });
}
function mouth(mood: Mood) {
  if (mood === 'bravo') return open('M50 102Q60 92 70 102', 4);
  if (mood === 'gelado') return open('M48 98l4 -3l4 4l4 -4l4 4l4 -4l4 3', 3.4);
  if (mood === 'dorme') return open('M55 97Q60 101 65 97', 3.6);
  if (mood === 'duvida') return open('M53 99Q60 93 68 97', 3.8);
  if (mood === 'forte') return open('M48 95Q60 104 73 92', 4.2);
  return `<path d="M46 92Q60 96 74 92Q70 103.500 60 103.500Q50 103.500 46 92Z" fill="${INK}"/><path d="M52.500 99.500Q60 96.800 67.500 99.500Q64.500 103.500 60 103.500Q55.500 103.500 52.500 99.500Z" fill="#f2738a"/>`;
}
/** Sinais em volta da cabeça. Ficam dentro do recorte de perto. */
const SIGNS: Partial<Record<Mood, string>> = {
  festa: open('M9 14v10M4 19h10M112 10v12M106 16h12', 3.4, '#e0b84f'),
  dorme: open('M101 6h9l-9 10h9M113 -6h6l-6 7h6', 3.2, '#a98bd6'),
  duvida: `${open('M104 6Q106 -3 113 0Q119 5 111 11V15', 3.8, '#a98bd6')}<circle cx="111" cy="22" r="2.6" fill="#a98bd6"/>`,
  bravo: open('M11 24q-6 -4 -2 -9q4 -5 -1 -9M109 24q6 -4 2 -9q-4 -5 1 -9', 3.4, '#e8503a'),
  gelado: open('M8 6v14M2 9.500l12 7M14 9.500l-12 7M112 6v14M106 9.500l12 7M118 9.500l-12 7', 2.8, '#6fb0d2'),
};

function head(id: string, mood: Mood, skin: Skin) {
  const flames = mood === 'fogo' ? `<g transform="translate(0 11) scale(1 0.9)">${FLAMES}</g>` : '';
  const frost = mood === 'gelado' ? '<path d="M0 0H120V46L108 40L101 50L93 37L84 47L76 35L67 45L60 34L52 46L44 35L36 48L27 38L19 51L12 41L0 47Z" fill="#f3fbff"/>' : '';
  return `${flames}${sides((side) => `<circle cx="${60 + side * 37}" cy="32" r="15" fill="${INK}"/><circle cx="${60 + side * 36}" cy="34" r="7" fill="${skin.dark}"/>`)}
<path d="${KNOT}" fill="#c9304c"/><g fill="url(#${id}pelo)">${HEAD}</g><clipPath id="${id}c">${HEAD}</clipPath>
<g clip-path="url(#${id}c)"><ellipse cx="60" cy="92" rx="27" ry="19" fill="#fff3df"/>${frost}<path d="M0 55Q60 28 120 55V67.500Q60 40.500 0 67.500Z" fill="${skin.band}"/></g>
${sides((side) => `<ellipse cx="${60 + side * 21}" cy="72" rx="15" ry="18" fill="${INK}" transform="rotate(${side * -32} ${60 + side * 21} 72)"/>`)}${eyes(mood)}
<path d="M53 81.500Q60 78 67 81.500Q66 88 60 89Q54 88 53 81.500Z" fill="${INK}"/>${mouth(mood)}${LEAVES}${SIGNS[mood] ? `<g transform="translate(0 -6)">${SIGNS[mood]}</g>` : ''}`;
}

const C = 140;
const fist = (x: number, y: number, size: number) => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(size)}" fill="${INK}"/>${open(`M${n(x - size * 0.5)} ${n(y - 5)}Q${n(x)} ${n(y - 10)} ${n(x + size * 0.5)} ${n(y - 5)}`, 2.8, SOFT)}`;
const plate = (x: number, y: number, width: number, height: number, color: string) => `<rect x="${n(x - width / 2)}" y="${n(y - height / 2)}" width="${width}" height="${height}" rx="5" fill="${color}"/>`;

type Prop = { behind?: string; legs?: string; arms: string; front?: string };
/** Braços, pernas e objetos de cada cena. A bicicleta é montada em `drawNorbi`, com o corpo menor. */
function propsOf(scene: Scene, { shoulder, hip, arm, leg }: Shape): Prop {
  const at = (side: number, x: number, y: number) => `${n(C + side * x)} ${n(y)}`;
  const size = arm * 0.62;
  if (scene === 'agacho') {
    const hand = Math.max(shoulder + 24, 68);
    return {
      behind: `${open('M10 136H270', 11)}${open('M10 136H270', 5, '#cfc6dc')}`,
      legs: sides((side) => {
        const [knee, foot] = [hip + 32, hip + 26];
        return `${open(`M${at(side, hip * 0.5, 214)}L${at(side, knee, 216)}L${at(side, foot, 248)}`, leg)}<ellipse cx="${n(C + side * (foot + 6))}" cy="257" rx="${n(leg * 0.66)}" ry="11" fill="${INK}"/>${open(`M${at(side, knee - 12, 209)}Q${at(side, knee, 204)} ${at(side, knee + 9, 212)}`, 3, SOFT)}`;
      }),
      arms: sides((side) => `${open(`M${at(side, shoulder * 0.8, 154)}L${at(side, hand + 4, 178)}L${at(side, hand, 140)}`, arm)}${fist(C + side * hand, 136, size)}${plate(C + side * 112, 136, 15, 84, '#e5586b')}${plate(C + side * 126, 136, 12, 58, '#e0b84f')}`),
    };
  }
  if (scene === 'rosca') {
    const elbow = shoulder + 22;
    return { arms: sides((side) => {
      const [x, y] = side > 0 ? [elbow + 14, 138] : [elbow + 10, 214];
      const middle = side > 0 ? `L${at(side, elbow, 186)}` : `Q${at(side, elbow + 8, 172)} `;
      const weight = C + side * x;
      return `${open(`M${at(side, shoulder * 0.8, 152)}${middle}${side > 0 ? 'L' : ''}${at(side, x, y)}`, arm)}${open(`M${n(weight - 24)} ${y}H${n(weight + 24)}`, 11)}${open(`M${n(weight - 24)} ${y}H${n(weight + 24)}`, 5, '#cfc6dc')}${plate(weight - 24, y, 14, 40, '#a98bd6')}${plate(weight + 24, y, 14, 40, '#a98bd6')}${fist(weight, y, size)}`;
    }) };
  }
  const held = (x: number, y: number) => sides((side) => open(`M${at(side, shoulder * 0.85, 152)}L${at(side, Math.max(shoulder + 14, x + 10), 184)}L${at(side, x, y)}`, arm));
  if (scene === 'prato') {
    return { arms: held(44, 206), front: `<circle cx="118" cy="184" r="15" fill="#e5586b"/>${open('M118 170Q119 163 124 161', 4)}<circle cx="162" cy="184" r="14" fill="#ff9d3d"/><path d="M126 190C120 166 132 156 140 154C150 158 158 168 152 190Z" fill="#4fc38a"/>${open('M140 164V186', 3)}<path d="M92 190H188C186 220 168 232 140 232C112 232 94 220 92 190Z" fill="#f4eff8"/>${open('M106 206Q112 218 124 222', 4, '#cbb9e0')}${fist(90, 206, size)}${fist(190, 206, size)}` };
  }
  return { arms: held(58, 204), front: `<rect x="82" y="154" width="116" height="80" rx="8" fill="#ffffff"/>${[[98, 18, '#a98bd6'], [122, 30, '#a98bd6'], [146, 42, '#a98bd6'], [170, 56, '#4fc38a']].map(([x, height, color]) => `<rect x="${x}" y="${226 - Number(height)}" width="15" height="${height}" rx="3" fill="${color}"/>`).join('')}${open('M96 194L128 180L158 164', 4, '#e0b84f')}${fist(82, 204, size)}${fist(198, 204, size)}` };
}

/** Cena da bicicleta: o corpo encolhe e senta no selim; a perna da frente passa por cima do quadro. */
const RIDE = { x: 6, y: 6, scale: 0.76 };
function bike({ shoulder, arm, leg }: Shape, art: string) {
  const { x, scale } = RIDE;
  const wheel = (cx: number) => `<circle cx="${cx}" cy="232" r="33" fill="none" ${line(12)}/><circle cx="${cx}" cy="232" r="33" fill="none" ${line(3, '#8f7bb0')}/>${open(`M${cx - 24} 232H${cx + 24}M${cx} 208V256M${cx - 17} 215L${cx + 17} 249M${cx + 17} 215L${cx - 17} 249`, 2.4, '#a98bd6')}<circle cx="${cx}" cy="232" r="6" fill="${GOLD}"/>`;
  const frame = 'M62 232L98 196L176 190L136 238L98 196M62 232L136 238M172 168L212 232';
  const shoulderX = x + (C + shoulder * 0.7) * scale;
  const [limb, thigh] = [Math.max(14, arm * scale), Math.max(15, leg * scale)];
  return `${open('M116 194L150 208L146 226', thigh)}${wheel(62)}${wheel(212)}${open(frame, 13)}${open(frame, 6, '#e5586b')}${art}
${open('M172 170L184 160H202', 12)}${open('M172 170L184 160H202', 5, '#cfc6dc')}${open(`M${n(shoulderX)} 123L${n(Math.max(shoulderX + 14, 176))} 152L196 159`, limb)}${fist(197, 158, limb * 0.62)}
<circle cx="136" cy="238" r="10" fill="${GOLD}"/>${open('M118 192L160 198L142 246', thigh)}${open('M128 189Q146 188 158 192', 3, SOFT)}<ellipse cx="148" cy="254" rx="16" ry="9" fill="${INK}"/>${open('M130 265H166', 6)}${open('M10 150H34M4 172H26M12 194H32', 5, '#a98bd6')}`;
}

function body(id: string, mood: Mood, skin: Skin, scene?: Scene) {
  const { shoulder, belly, hip, arm, leg, cape } = SHAPE;
  const belt = skin.band;
  const pose: Pose = mood === 'forte' || mood === 'festa' || mood === 'fogo' ? 'forca' : mood === 'bravo' ? 'cintura' : mood === 'oi' ? 'aceno' : 'caido';
  const torso = `M${C} 132C${C + shoulder} 132 ${C + shoulder + 4} 158 ${C + belly} 192C${C + belly} 222 ${C + hip} 232 ${C} 232C${C - hip} 232 ${C - belly} 222 ${C - belly} 192C${C - shoulder - 4} 158 ${C - shoulder} 132 ${C} 132Z`;
  const at = (side: number, x: number, y: number) => `${n(C + side * x)} ${n(y)}`;
  // Capa curta, presa nos ombros.
  const back = `<path d="M${C - shoulder + 4} 140C${C - cape + 6} 164 ${C - cape - 4} 204 ${C - cape - 2} 236Q${C - 58} 246 ${C - 40} 236Q${C - 20} 250 ${C} 238Q${C + 20} 250 ${C + 40} 236Q${C + 58} 246 ${C + cape + 2} 236C${C + cape + 4} 204 ${C + cape - 6} 164 ${C + shoulder - 4} 140Z" fill="url(#${id}capa)"/>${sides((side) => open(`M${at(side, shoulder + 12, 176)}Q${at(side, cape - 14, 204)} ${at(side, cape - 13, 226)}`, 3.4, '#4d3288'))}`;
  const legs = sides((side) => {
    const x = C + side * Math.max(hip * 0.62, 16);
    return `${open(`M${n(x)} 218V246`, leg)}<ellipse cx="${n(x + side * 5)}" cy="256" rx="${n(leg * 0.62)}" ry="11" fill="${INK}"/>${open(`M${n(x + side * 5 - leg * 0.3)} 250Q${n(x + side * 5)} 246 ${n(x + side * 5 + leg * 0.3)} 250`, 2.6, SOFT)}`;
  });
  const sash = 207;
  const trunk = `<clipPath id="${id}b"><path d="${torso}"/></clipPath><path d="${torso}" fill="url(#${id}pelo)"/><g clip-path="url(#${id}b)"><ellipse cx="${C}" cy="200" rx="${belly - 13}" ry="40" fill="#fff3df"/><path d="M40 126H240V156Q${C} 172 40 156Z" fill="${INK}"/>
<path d="M40 ${sash}Q${C} ${sash + 12} 240 ${sash}V${sash + 13}Q${C} ${sash + 25} 40 ${sash + 13}Z" fill="${belt}"/></g>
<path d="M${C + 8} ${sash + 14}L${C - 2} ${sash + 38}L${C + 9} ${sash + 40}L${C + 15} ${sash + 18}L${C + 26} ${sash + 36}L${C + 34} ${sash + 29}L${C + 18} ${sash + 10}Z" fill="${belt}"/><circle cx="${C + 13}" cy="${sash + 13}" r="7.500" fill="${belt}"/>`;
  const arms = sides((side) => {
    if (pose === 'aceno' && side > 0) {
      const x = C + shoulder + 49;
      return `${open(`M${at(1, shoulder * 0.8, 156)}L${at(1, shoulder + 34, 166)}L${n(x - 1)} 128`, arm)}<circle cx="${n(x)}" cy="118" r="19" fill="${INK}"/><ellipse cx="${n(x)}" cy="123" rx="8" ry="6.5" fill="#ff9d94"/>${[[-11, 112], [0, 106], [11, 112]].map(([dx, y]) => `<circle cx="${n(x + dx)}" cy="${y}" r="3.6" fill="#ff9d94"/>`).join('')}`;
    }
    if (pose === 'cintura') return open(`M${at(side, shoulder * 0.8, 154)}L${at(side, shoulder + 34, 180)}L${at(side, shoulder - 4, 202)}`, arm);
    if (pose === 'forca') {
      const elbow = shoulder + 42;
      return `${open(`M${at(side, shoulder * 0.8, 152)}L${at(side, elbow, 162)}L${at(side, elbow + 3, 116)}`, arm)}<path d="M${at(side, elbow + 2, 134)}L${at(side, elbow + 3, 125)}" stroke="${belt}" stroke-width="${arm + 2}"/><circle cx="${C + side * (elbow + 3)}" cy="110" r="${n(arm * 0.62)}" fill="${INK}"/>${open(`M${at(side, elbow - 3, 105)}Q${at(side, elbow + 3, 101)} ${at(side, elbow + 9, 105)}`, 2.8, SOFT)}`;
    }
    return open(`M${at(side, shoulder * 0.8, 150)}Q${at(side, shoulder + 14, 172)} ${at(side, shoulder + 8, 204)}`, arm) + open(`M${at(side, shoulder + 9, 168)}Q${at(side, shoulder + 13, 180)} ${at(side, shoulder + 11, 192)}`, 2.6, SOFT);
  });
  if (scene === 'bike') {
    const wave = `${open(`M${at(-1, shoulder * 0.8, 152)}L${at(-1, shoulder + 34, 166)}L${at(-1, shoulder + 40, 124)}`, arm)}${fist(C - shoulder - 40, 116, arm * 0.62)}`;
    return `${back}${trunk}${wave}`;
  }
  if (scene) {
    const { behind = '', legs: bent = legs, arms: busy, front = '' } = propsOf(scene, SHAPE);
    return `${back}${behind}${bent}${trunk}${busy}${front}`;
  }
  return `${back}${legs}${trunk}${arms}`;
}

/** A mesma silhueta, mais grossa e de uma cor só, atrás do desenho: sem ela as partes pretas somem no tema escuro. */
const halo = (art: string) => `<g stroke="#cbb4ee" stroke-width="6" stroke-linejoin="round">${art
  .replace(/<clipPath[\s\S]*?<\/clipPath>/g, '').replace(/<g clip-path[\s\S]*?<\/g>/g, '').replace(/ opacity="[^"]*"/g, '')
  .replace(/fill="(?!none)[^"]*"/g, 'fill="#cbb4ee"').replace(/stroke="[^"]*"/g, 'stroke="#cbb4ee"')
  .replace(/stroke-width="([\d.]+)"/g, (_, width: string) => `stroke-width="${Number(width) + 6}"`)}</g>`;

const gradient = (id: string, from: string, to: string) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient>`;
const gradients = (id: string, skin: Skin) => `<defs>${gradient(`${id}pelo`, skin.light, skin.dark)}${gradient(`${id}capa`, '#a98bd6', '#6a4a9e')}</defs>`;
const skinOf = (mood: Mood) => SKINS[mood] ?? NORMAL;

/** `id` não pode repetir na mesma página. Para tamanhos pequenos, use `drawFace`. */
export function drawNorbi({ scene, mood = scene === 'agacho' || scene === 'rosca' ? 'forte' : 'oi', id = 'norbi' }: { scene?: Scene; mood?: Mood; id?: string }) {
  const skin = skinOf(mood);
  const figure = `${body(id, mood, skin, scene)}<g transform="translate(${C} ${SHAPE.headY}) scale(${SHAPE.head}) translate(-60 -64)">${head(id, mood, skin)}</g>`;
  const art = scene === 'bike' ? bike(SHAPE, `<g transform="translate(${RIDE.x} ${RIDE.y}) scale(${RIDE.scale})">${figure}</g>`) : figure;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 280">${gradients(id, skin)}${halo(art)}${art}</svg>`;
}

/** Só o rosto: para o ícone e os tamanhos pequenos. `span` é o tamanho do quadro; o rosto ocupa cerca de 126. `background` são as duas cores do degradê do ícone. */
export function drawFace({ span = 142, background, mood = 'oi', id = 'rosto' }: { span?: number; background?: [string, string]; mood?: Mood; id?: string } = {}) {
  const [x, y] = [60 - span / 2, 59.5 - span / 2];
  const skin = skinOf(mood);
  const art = head(id, mood, skin);
  const back = background ? `<linearGradient id="${id}fundo" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${background[0]}"/><stop offset="1" stop-color="${background[1]}"/></linearGradient><rect x="${x}" y="${y}" width="${span}" height="${span}" fill="url(#${id}fundo)"/>` : halo(art);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${span} ${span}">${gradients(id, skin)}${back}${art}</svg>`;
}

/**
 * Símbolo da marca (26/12/2026): um "N" que é um panda-laranja, com orelhas, manchas claras e focinho. Opção 2 de docs/conselho/icones/rodada-8, escolhida pelo dono, com a orelha alisada.
 * Ocupa 328 por 334, com o centro em (256, 259).
 */
const LOGO = 'M92 408V138C92 96 120 84 148 98C164 106 178 124 194 140L322 268V148C322 124 344 108 364 98C392 84 420 96 420 138V408A18 18 0 0 1 402 426H336Q324 426 315 417L190 294V408A18 18 0 0 1 172 426H110A18 18 0 0 1 92 408Z';
const [ORANGE, CREAM, DARK, RUST] = ['#f2943f', '#fdf3e6', '#2b1a57', '#b4531f'];
const both = (draw: (side: number) => string) => draw(-1) + draw(1);
const spot = (side: number, x: number, y: number, rx: number, ry: number, color: string, turn = 0) => `<ellipse cx="${256 + side * x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${color}"${turn ? ` transform="rotate(${side * turn} ${256 + side * x} ${y})"` : ''}/>`;
const logoBody = (color: string) => `<path d="${LOGO}" fill="${color}"/>`;
const logoEars = (color: string) => both((side) => spot(side, 133, 126, 19, 16, color));
const logoEyes = (color: string) => both((side) => spot(side, 109, 232, 31, 36, color));
const logoPatches = both((side) => spot(side, 104, 177, 27, 15, CREAM, 16) + spot(side, 134, 286, 24, 15, CREAM, -16));
const logoSnout = (color: string, nose: string) => `<ellipse cx="256" cy="282" rx="46" ry="34" fill="${color}"/><ellipse cx="256" cy="270" rx="18" ry="13" fill="${nose}"/><path d="M240 291Q256 306 272 291" fill="none" stroke="${nose}" stroke-width="9" stroke-linecap="round"/>`;
const LOGO_CENTER = [256, 259];
const logo = `${logoBody(ORANGE)}${logoEars(RUST)}${logoPatches}${logoEyes(DARK)}<circle cx="156" cy="219" r="14" fill="#fff"/><circle cx="374" cy="219" r="14" fill="#fff"/>${logoSnout(CREAM, DARK)}`;
/** `span` é o tamanho do quadro: 460 no ícone comum; 750 onde o Android corta as bordas em círculo. */
export function drawLogo({ span = 460, background, id = 'marca' }: { span?: number; background?: [string, string]; id?: string } = {}) {
  const [x, y] = LOGO_CENTER.map((center) => center - span / 2);
  const back = background ? `${gradient(`${id}fundo`, ...background)}<rect x="${x}" y="${y}" width="${span}" height="${span}" fill="url(#${id}fundo)"/>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${span} ${span}">${back}${logo}</svg>`;
}
/** Uma cor só: o Android pinta assim o ícone dos lembretes e os ícones na cor do celular. Olhos, orelhas e focinho são furos. */
export const drawSilhouette = (span: number) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${LOGO_CENTER[0] - span / 2} ${LOGO_CENTER[1] - span / 2} ${span} ${span}"><mask id="furos"><rect width="600" height="600" fill="#fff"/>${logoEars('#000')}${logoEyes('#000')}${logoSnout('#000', '#fff')}</mask><g mask="url(#furos)">${logoBody('#fff')}</g></svg>`;
