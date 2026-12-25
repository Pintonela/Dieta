/**
 * O desenho do Norbi: panda guerreiro com juba de mico-leão-dourado e casco de tatu.
 * É só texto SVG, para a tela, o ícone e os testes usarem o mesmo desenho.
 */
/** `oi` recebe, `forte` treina, `festa` comemora, `duvida` pergunta ou avisa, `dorme` espera, `fogo` está em ofensiva, `bravo` e `gelado` sentem falta da pessoa. */
export type Mood = 'oi' | 'forte' | 'festa' | 'fogo' | 'duvida' | 'dorme' | 'bravo' | 'gelado';
/** A fase acompanha a constância, nunca o peso nem o corpo da pessoa: 1 magrinho, 2 gordinho, 3 fortinho, 4 guerreiro. */
export type Stage = 1 | 2 | 3 | 4;
/** Cena de cada tela: cardio na bicicleta, agachamento, bíceps, comida e gráfico da evolução. */
export type Scene = 'bike' | 'agacho' | 'rosca' | 'prato' | 'grafico';
export const SCENES: Scene[] = ['bike', 'agacho', 'rosca', 'prato', 'grafico'];
export const STAGE_NAMES: Record<Stage, string> = { 1: 'Aprendiz', 2: 'Cheio de energia', 3: 'Forte', 4: 'Guerreiro' };
export const stageOf = (weeksTrained: number): Stage => (weeksTrained >= 6 ? 4 : weeksTrained >= 4 ? 3 : weeksTrained >= 2 ? 2 : 1);

const INK = '#1d1330';
const SOFT = '#54417a';
const GOLD = '#ffd98a';
type Skin = { light: string; fur: string; dark: string; face: string };
const NORMAL: Skin = { light: '#ffc761', fur: '#f3a033', dark: '#cf6a1c', face: '#ffffff' };
/** A cor muda junto: o humor precisa ser visto de longe e em tamanho pequeno. */
const SKINS: Partial<Record<Mood, Skin>> = {
  fogo: { light: '#ffe17a', fur: '#ffb330', dark: '#e8661c', face: '#ffffff' },
  bravo: { light: '#ff8a5c', fur: '#e8503a', dark: '#a92a1f', face: '#ffece6' },
  gelado: { light: '#d9f3ff', fur: '#9fd6ee', dark: '#5b9fc4', face: '#eaf7fd' },
};
type Pose = 'caido' | 'barriga' | 'forca' | 'saudacao';
type Shape = { shoulder: number; belly: number; hip: number; arm: number; leg: number; shell: number; head: number; headY: number; mane: number; pose: Pose; belt: string };
const SHAPES: Record<Stage, Shape> = {
  1: { shoulder: 27, belly: 24, hip: 23, arm: 15, leg: 19, shell: 50, head: 1.14, headY: 92, mane: 0.88, pose: 'caido', belt: '#f4eff8' },
  2: { shoulder: 46, belly: 70, hip: 56, arm: 24, leg: 30, shell: 88, head: 1.2, headY: 88, mane: 0.94, pose: 'barriga', belt: '#e0b84f' },
  3: { shoulder: 56, belly: 40, hip: 36, arm: 25, leg: 30, shell: 80, head: 1.14, headY: 84, mane: 0.97, pose: 'forca', belt: '#4fc38a' },
  4: { shoulder: 62, belly: 42, hip: 38, arm: 26, leg: 32, shell: 92, head: 1.2, headY: 84, mane: 1.03, pose: 'saudacao', belt: '#e5586b' },
};

const line = (width: number, color = INK) => `stroke="${color}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"`;
const open = (d: string, width: number, color = INK) => `<path d="${d}" fill="none" ${line(width, color)}/>`;
const n = (value: number) => String(Math.round(value * 10) / 10);
const sides = (draw: (side: -1 | 1) => string) => draw(-1) + draw(1);

/** Metade direita da juba: mechas penteadas para fora e para baixo. A esquerda é o espelho. */
const TUFTS = [[60, 20], [73, 20], [88, 25], [103, 27], [100, 39], [116, 52], [106, 59], [117, 78], [101, 78], [106, 99], [89, 93], [83, 111], [72, 101], [60, 114]];
function mane(size: number) {
  const place = ([x, y]: number[], mirror: boolean) => [60 + (mirror ? -1 : 1) * (x - 60) * size, 62 + (y - 62) * size];
  const right = TUFTS.map((tuft) => place(tuft, false));
  const points = [...right, ...TUFTS.map((tuft) => place(tuft, true)).reverse().slice(1)];
  return `M${right[0].map(n).join(' ')}${points.slice(1).map(([x, y], index) => {
    const [fromX, fromY] = points[index];
    const bulge = (index < TUFTS.length - 1 ? index % 2 === 0 : index % 2 !== 0) ? 1.09 : 0.97;
    return `Q${n(60 + ((fromX + x) / 2 - 60) * bulge)} ${n(62 + ((fromY + y) / 2 - 62) * bulge)} ${n(x)} ${n(y)}`;
  }).join('')}Z`;
}

/** Chamas da ofensiva, atrás da juba. */
const FLAMES = `<path d="M16 104C-4 92 -3 68 6 56C8 64 12 66 15 64C5 44 8 24 22 8C22 18 26 22 31 21C33 10 42 0 54 -7C52 2 57 6 62 5C68 3 72 -1 73 -7C84 0 90 11 91 21C97 21 100 16 99 7C113 24 116 44 106 64C110 65 113 62 115 55C124 70 124 92 104 104Z" fill="#ff6b2c" ${line(3.4)}/><path d="M20 98C8 84 10 70 15 74C20 60 14 44 22 26C28 34 34 30 36 22C44 10 58 14 62 12C76 10 84 22 86 26C92 32 97 30 99 26C107 44 100 60 105 74C111 70 112 84 100 98Z" fill="#ffc83d"/>`;
const SHIELD = 'M60 58C54 51 41 45 37 34C35 17 47 7 60 7C73 7 85 17 83 34C79 45 66 51 60 58Z';
const FACE = 'M60 55C65 41 95 40 95 66C95 86 79 97 60 97C41 97 25 86 25 66C25 40 55 41 60 55Z';

function eyes(mood: Mood) {
  if (mood === 'festa') return open('M39 70Q46 60 53 70M67 70Q74 60 81 70', 4, '#ffffff');
  if (mood === 'dorme') return open('M39 66Q46 74 53 66M67 66Q74 74 81 66', 4, '#ffffff');
  return sides((side) => {
    const x = 60 + side * 13.5;
    const pupil = x - side;
    return `<ellipse cx="${x}" cy="67" rx="7.4" ry="8.4" fill="#fff"/><circle cx="${pupil}" cy="67.8" r="5.9" fill="${INK}"/><path d="M${pupil - 4} 69.500Q${pupil} 75.500 ${pupil + 4} 69.500Q${pupil} 72 ${pupil - 4} 69.500Z" fill="#c98a3a"/><circle cx="${pupil + 2}" cy="65" r="2.3" fill="#fff"/><circle cx="${pupil - 2.4}" cy="69" r="1.1" fill="#fff"/>`;
  }) + (mood === 'gelado' ? `<path d="M37 66Q46 52 55 66ZM65 66Q74 52 83 66Z" fill="${INK}"/>` : '');
}
const BROWS: Partial<Record<Mood, string>> = { forte: 'M36 49L53 56M84 49L67 56', fogo: 'M36 49L53 56M84 49L67 56', bravo: 'M35 47L54 58M85 47L66 58', duvida: 'M37 53L52 51M68 47Q76 42 84 48' };
function mouth(mood: Mood, stage: Stage) {
  if (mood === 'bravo') return open('M52 92Q60 84 68 92', 3.4);
  if (mood === 'gelado') return open('M51 90l3.600 -2.600l3.600 3.600l3.600 -3.600l3.600 3.600l3.600 -2.600', 3);
  if (mood === 'dorme') return open('M56 90Q60 93 64 90', 3);
  if (mood === 'duvida') return open('M54 91Q61 86 67 90', 3);
  if (mood === 'forte') return open('M51 88Q60 94 70 86', 3.2);
  return `<path d="M${stage === 1 ? '54 88Q60 93 66 88Q60 89 54 88' : '51 87Q60 98 69 87Q60 89.500 51 87'}Z" fill="#e5586b" ${line(2.4)}/>`;
}
/** Sinais em volta da cabeça. Ficam dentro do recorte de perto. */
const SIGNS: Partial<Record<Mood, string>> = {
  festa: open('M9 14v10M4 19h10M112 10v12M106 16h12', 3.4, '#e0b84f'),
  dorme: open('M101 6h9l-9 10h9M113 -6h6l-6 7h6', 3.2, '#a98bd6'),
  duvida: `${open('M104 6Q106 -3 113 0Q119 5 111 11V15', 3.8, '#a98bd6')}<circle cx="111" cy="22" r="2.6" fill="#a98bd6"/>`,
  bravo: open('M11 24q-6 -4 -2 -9q4 -5 -1 -9M109 24q6 -4 2 -9q-4 -5 1 -9', 3.4, '#e8503a'),
  gelado: open('M8 6v14M2 9.500l12 7M14 9.500l-12 7M112 6v14M106 9.500l12 7M118 9.500l-12 7', 2.8, '#6fb0d2'),
};

function head(id: string, mood: Mood, stage: Stage, skin: Skin) {
  const { mane: size } = SHAPES[stage];
  const outer = mane(size);
  return `${mood === 'fogo' ? FLAMES : ''}<path d="${outer}" fill="url(#${id}pelo)" ${line(3.6)}/><path d="${mane(size * 0.84)}" fill="${skin.light}" opacity="0.75"/>
${open('M28 58l-7 -3M27 72l-8 3M32 86l-6 6M92 58l7 -3M93 72l8 3M88 86l6 6M52 101l-2 6M68 101l2 6', 2.4, skin.dark)}
${sides((side) => `<circle cx="${60 + side * 31}" cy="28" r="15" fill="${INK}"/><circle cx="${60 + side * 31}" cy="29" r="8" fill="${skin.dark}"/><circle cx="${60 + side * 31}" cy="31" r="5.4" fill="${skin.fur}"/>${open(side < 0 ? 'M19 25Q21 17 29 16.500' : 'M91 16.500Q98 17 101 23', 2.4, SOFT)}`)}
<path d="${FACE}" fill="${skin.face}"/><path d="M27 72C31 88 45 95 60 95C75 95 89 88 93 72C94 87 79 97 60 97C41 97 26 87 27 72Z" fill="#cbb9e0" opacity="0.7"/><path d="${FACE}" fill="none" ${line(3)}/>
${sides((side) => `<ellipse cx="${60 + side * 15.5}" cy="67" rx="11.4" ry="13.6" fill="${INK}" transform="rotate(${side * -28} ${60 + side * 15.5} 67)"/>`)}${eyes(mood)}
<ellipse cx="34" cy="83" rx="5" ry="3.200" fill="#ff9d94" opacity="0.85"/><ellipse cx="86" cy="83" rx="5" ry="3.200" fill="#ff9d94" opacity="0.85"/>
<path d="M54 79Q60 75 66 79Q65 84.500 60 85.500Q55 84.500 54 79Z" fill="${INK}"/><ellipse cx="58" cy="79.2" rx="1.900" ry="1" fill="#fff" opacity="0.8"/>${mouth(mood, stage)}
<clipPath id="${id}t"><path d="${SHIELD}"/></clipPath><path d="${SHIELD}" fill="url(#${id}casco)"/><g clip-path="url(#${id}t)"><path d="M30 14Q60 28 90 14V26Q60 41 30 26Z" fill="#c3aaee" ${line(2.4)}/><path d="M30 38Q60 54 90 38V70H30Z" fill="#b79be6" ${line(2.4)}/>${open('M45 17Q49 11 57 10.500', 3, '#ffffff')}<circle cx="60" cy="46" r="3.200" fill="${GOLD}" ${line(1.8)}/></g><path d="${SHIELD}" fill="none" ${line(3.2)}/>
${mood === 'gelado' ? `<path d="M38 26Q60 40 82 26L80 42L75 35L70 50L64 40L59 54L53 40L48 49L44 35L40 42Z" fill="#eefaff" ${line(1.8, '#6fb0d2')}/>` : ''}${BROWS[mood] ? open(BROWS[mood], 5) : ''}${SIGNS[mood] ?? ''}`;
}

const C = 140;
const fist = (x: number, y: number, size: number) => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(size)}" fill="${INK}"/>${open(`M${n(x - size * 0.5)} ${n(y - 5)}Q${n(x)} ${n(y - 10)} ${n(x + size * 0.5)} ${n(y - 5)}`, 2.8, SOFT)}`;
const plate = (x: number, y: number, width: number, height: number, color: string) => `<rect x="${n(x - width / 2)}" y="${n(y - height / 2)}" width="${width}" height="${height}" rx="5" fill="${color}" ${line(4)}/>`;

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
    return { arms: held(44, 206), front: `<circle cx="118" cy="184" r="15" fill="#e5586b" ${line(4)}/>${open('M118 170Q119 163 124 161', 4)}<circle cx="162" cy="184" r="14" fill="#ff9d3d" ${line(4)}/><path d="M126 190C120 166 132 156 140 154C150 158 158 168 152 190Z" fill="#4fc38a" ${line(4)}/>${open('M140 164V186', 3)}<path d="M92 190H188C186 220 168 232 140 232C112 232 94 220 92 190Z" fill="#f4eff8" ${line(5)}/>${open('M106 206Q112 218 124 222', 4, '#cbb9e0')}${fist(90, 206, size)}${fist(190, 206, size)}` };
  }
  return { arms: held(58, 204), front: `<rect x="82" y="154" width="116" height="80" rx="8" fill="#ffffff" ${line(5)}/>${[[98, 18, '#a98bd6'], [122, 30, '#a98bd6'], [146, 42, '#a98bd6'], [170, 56, '#4fc38a']].map(([x, height, color]) => `<rect x="${x}" y="${226 - Number(height)}" width="15" height="${height}" rx="3" fill="${color}" ${line(3)}/>`).join('')}${open('M96 194L128 180L158 164', 4, '#e0b84f')}${fist(82, 204, size)}${fist(198, 204, size)}` };
}

/** Cena da bicicleta: o corpo encolhe e senta no selim; a perna da frente passa por cima do quadro. */
const RIDE = { x: 6, y: 6, scale: 0.76 };
function bike({ shoulder, arm, leg }: Shape, art: string) {
  const { x, scale } = RIDE;
  const wheel = (cx: number) => `<circle cx="${cx}" cy="232" r="33" fill="none" ${line(12)}/><circle cx="${cx}" cy="232" r="33" fill="none" ${line(3, '#8f7bb0')}/>${open(`M${cx - 24} 232H${cx + 24}M${cx} 208V256M${cx - 17} 215L${cx + 17} 249M${cx + 17} 215L${cx - 17} 249`, 2.4, '#a98bd6')}<circle cx="${cx}" cy="232" r="6" fill="${GOLD}" ${line(3)}/>`;
  const frame = 'M62 232L98 196L176 190L136 238L98 196M62 232L136 238M172 168L212 232';
  const shoulderX = x + (C + shoulder * 0.7) * scale;
  const [limb, thigh] = [Math.max(14, arm * scale), Math.max(15, leg * scale)];
  return `${open('M116 194L150 208L146 226', thigh)}${wheel(62)}${wheel(212)}${open(frame, 13)}${open(frame, 6, '#e5586b')}${art}
${open('M172 170L184 160H202', 12)}${open('M172 170L184 160H202', 5, '#cfc6dc')}${open(`M${n(shoulderX)} 123L${n(Math.max(shoulderX + 14, 176))} 152L196 159`, limb)}${fist(197, 158, limb * 0.62)}
<circle cx="136" cy="238" r="10" fill="${GOLD}" ${line(4)}/>${open('M118 192L160 198L142 246', thigh)}${open('M128 189Q146 188 158 192', 3, SOFT)}<ellipse cx="148" cy="254" rx="16" ry="9" fill="${INK}"/>${open('M130 265H166', 6)}${open('M10 150H34M4 172H26M12 194H32', 5, '#a98bd6')}`;
}

function body(id: string, mood: Mood, stage: Stage, close: boolean, scene?: Scene) {
  const { shoulder, belly, hip, arm, leg, shell, belt } = SHAPES[stage];
  const pose: Pose = !close && (mood === 'forte' || mood === 'festa' || mood === 'fogo') ? 'forca' : SHAPES[stage].pose;
  const torso = `M${C} 132C${C + shoulder} 132 ${C + shoulder + 4} 158 ${C + belly} 192C${C + belly} 222 ${C + hip} 232 ${C} 232C${C - hip} 232 ${C - belly} 222 ${C - belly} 192C${C - shoulder - 4} 158 ${C - shoulder} 132 ${C} 132Z`;
  const tall = shell * 0.86;
  const at = (side: number, x: number, y: number) => `${n(C + side * x)} ${n(y)}`;
  const dome = (extra: string) => `<ellipse cx="${C}" cy="178" rx="${shell}" ry="${n(tall)}" ${extra}/>`;
  const start = C + shell * 0.72;
  const tail = `M${n(start)} 212Q${n(start + 44)} 218 ${n(start + 38)} 178`;
  const back = `${open(tail, 20)}${open(tail, 11, '#8f6cc4')}<path d="${tail}" fill="none" stroke="#c3aaee" stroke-width="11" stroke-dasharray="6 8"/>
<clipPath id="${id}c">${dome('')}</clipPath>${dome(`fill="#5b3f8c" ${line(6)}`)}<g clip-path="url(#${id}c)">${[0.87, 0.73, 0.59].map((part, index) => `<ellipse cx="${C}" cy="188" rx="${n(shell * part)}" ry="${n(tall * part * 1.08)}" fill="${['#7d59b5', '#a98bd6', '#7d59b5'][index]}" ${line(4)}/>`).join('')}${open(`M${n(C - shell * 0.9)} 165Q${n(C - shell * 0.8)} ${n(178 - tall * 0.75)} ${n(C - shell * 0.45)} ${n(178 - tall * 0.9)}`, 4, '#d9c8f7')}</g>${dome(`fill="none" ${line(6)}`)}`;
  const legs = sides((side) => {
    const x = C + side * Math.max(hip * 0.62, 16);
    return `${open(`M${n(x)} 218V246`, leg)}<ellipse cx="${n(x + side * 5)}" cy="256" rx="${n(leg * 0.62)}" ry="11" fill="${INK}"/>${open(`M${n(x + side * 5 - leg * 0.3)} 250Q${n(x + side * 5)} 246 ${n(x + side * 5 + leg * 0.3)} 250`, 2.6, SOFT)}`;
  });
  const sash = stage === 2 ? 212 : 205;
  const trunk = `<clipPath id="${id}b"><path d="${torso}"/></clipPath><path d="${torso}" fill="url(#${id}barriga)"/><g clip-path="url(#${id}b)"><path d="M40 126H240V156Q${C} 172 40 156Z" fill="${INK}"/>
${stage >= 3 ? open(`M${C - 26} 172Q${C - 13} 184 ${C} 174Q${C + 13} 184 ${C + 26} 172M${C} 174V200M${C - 12} 191H${C + 12}`, 3.6, '#bfb0d2') : ''}${stage === 2 ? open(`M${C - 5} 198Q${C} 203 ${C + 5} 198`, 3.6, '#bfb0d2') : ''}
<path d="M40 ${sash}Q${C} ${sash + 12} 240 ${sash}V${sash + 13}Q${C} ${sash + 25} 40 ${sash + 13}Z" fill="${belt}" ${line(4)}/></g><path d="${torso}" fill="none" ${line(6)}/>
<path d="M${C + 8} ${sash + 14}L${C - 2} ${sash + 38}L${C + 9} ${sash + 40}L${C + 15} ${sash + 18}L${C + 26} ${sash + 36}L${C + 34} ${sash + 29}L${C + 18} ${sash + 10}Z" fill="${belt}" ${line(3.5)}/><circle cx="${C + 13}" cy="${sash + 13}" r="7.500" fill="${belt}" ${line(3.5)}/>`;
  const arms = sides((side) => {
    if (pose === 'caido') return open(`M${at(side, shoulder * 0.8, 150)}Q${at(side, shoulder + 14, 172)} ${at(side, shoulder + 8, 204)}`, arm) + open(`M${at(side, shoulder + 9, 168)}Q${at(side, shoulder + 13, 180)} ${at(side, shoulder + 11, 192)}`, 2.6, SOFT);
    if (pose === 'barriga') return open(`M${at(side, shoulder * 0.9, 152)}Q${at(side, belly + 22, 166)} ${at(side, belly * 0.92, 194)}`, arm) + open(`M${at(side, shoulder + 14, 154)}Q${at(side, belly + 13, 164)} ${at(side, belly + 10, 178)}`, 3, SOFT);
    if (pose === 'forca') {
      const elbow = shoulder + 42;
      return `${open(`M${at(side, shoulder * 0.8, 152)}L${at(side, elbow, 162)}L${at(side, elbow + 3, 116)}`, arm)}${stage >= 2 ? `<ellipse cx="${n(C + side * (shoulder + 19))}" cy="146" rx="17" ry="13" fill="${INK}"/>${open(`M${at(side, shoulder + 7, 146)}Q${at(side, shoulder + 19, 134)} ${at(side, shoulder + 30, 145)}`, 4, SOFT)}` : ''}<path d="M${at(side, elbow + 2, 134)}L${at(side, elbow + 3, 125)}" stroke="${belt}" stroke-width="${arm + 2}"/><circle cx="${C + side * (elbow + 3)}" cy="110" r="${n(arm * 0.62)}" fill="${INK}"/>${open(`M${at(side, elbow - 3, 105)}Q${at(side, elbow + 3, 101)} ${at(side, elbow + 9, 105)}`, 2.8, SOFT)}`;
    }
    const path = `M${at(side, shoulder * 0.85, 152)}L${at(side, shoulder + 16, 196)}L${at(side, 16, 172)}`;
    return `${open(path, arm + 4, SOFT)}${open(path, arm)}<path d="M${at(side, 44, 181.5)}L${at(side, 34, 178.5)}" stroke="${belt}" stroke-width="${arm + 2}"/>
<g transform="translate(${n(C + side * (shoulder * 0.86 + 5))} 150) scale(${side} 1) rotate(18)"><path d="M-22 12C-24 -14 24 -20 32 20Q4 26 -22 12Z" fill="url(#${id}casco)" ${line(4.5)}/><path d="M-20 5Q6 -1 29 12L31 17Q6 10 -21 10Z" fill="#c3aaee"/>${open('M-19 2Q6 -4 27 8', 3.2)}${open('M-12 -5Q-4 -10 7 -8', 3, '#ffffff')}</g>`;
  });
  if (scene === 'bike') {
    const wave = `${open(`M${at(-1, shoulder * 0.8, 152)}L${at(-1, shoulder + 34, 166)}L${at(-1, shoulder + 40, 124)}`, arm)}${fist(C - shoulder - 40, 116, arm * 0.62)}`;
    return `${back}${trunk}${wave}`;
  }
  if (scene) {
    const { behind = '', legs: bent = legs, arms: busy, front = '' } = propsOf(scene, SHAPES[stage]);
    return `${back}${behind}${bent}${trunk}${busy}${front}`;
  }
  const fists = pose === 'saudacao' ? `<circle cx="${C - 6}" cy="170" r="17" fill="${INK}" ${line(3, SOFT)}/>${open(`M${C + 13} 153Q${C + 27} 168 ${C + 16} 187`, 4, SOFT)}` : '';
  return `${back}${legs}${trunk}${arms}${fists}`;
}

/** A mesma silhueta, mais grossa e de uma cor só, atrás do desenho: sem ela as partes pretas somem no tema escuro. */
const halo = (art: string) => art
  .replace(/<clipPath[\s\S]*?<\/clipPath>/g, '').replace(/<g clip-path[\s\S]*?<\/g>/g, '').replace(/ opacity="[^"]*"/g, '')
  .replace(/fill="(?!none)[^"]*"/g, 'fill="#cbb4ee"').replace(/stroke="[^"]*"/g, 'stroke="#cbb4ee"')
  .replace(/stroke-width="([\d.]+)"/g, (_, width: string) => `stroke-width="${Number(width) + 6}"`);

/** `close` mostra da cabeça ao peito, para tamanhos pequenos. `id` não pode repetir na mesma página. */
export function drawNorbi({ scene, mood = scene === 'agacho' || scene === 'rosca' ? 'forte' : 'oi', stage = 2, close = false, id = 'norbi', background, box }: { scene?: Scene; box?: string; mood?: Mood; stage?: Stage; close?: boolean; id?: string; background?: string }) {
  const skin = SKINS[mood] ?? NORMAL;
  const { head: scale, headY } = SHAPES[stage];
  const gradient = (name: string, from: string, to: string) => `<linearGradient id="${id}${name}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient>`;
  const figure = `${body(id, mood, stage, close, scene)}<g transform="translate(${C} ${headY}) scale(${scale}) translate(-60 -62)">${head(id, mood, stage, skin)}</g>`;
  const art = scene === 'bike' ? bike(SHAPES[stage], `<g transform="translate(${RIDE.x} ${RIDE.y}) scale(${RIDE.scale})">${figure}</g>`) : figure;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box ?? (close ? '50 0 180 180' : '0 0 280 280')}"><defs>${gradient('pelo', skin.fur, skin.dark)}${gradient('casco', '#a98bd6', '#6a4a9e')}${gradient('barriga', '#ffffff', '#ddd0ec')}</defs>${background ? `<rect width="280" height="280" fill="${background}"/>` : ''}${halo(art)}${art}</svg>`;
}

/** Só o rosto do guerreiro, para o ícone do app: pequeno, os braços e a armadura viram um borrão. `span` é o tamanho do quadro; o rosto ocupa cerca de 126. */
export function drawFace(span: number, background?: string) {
  const [x, y] = [60 - span / 2, 61 - span / 2];
  const art = head('rosto', 'forte', 4, NORMAL);
  const gradient = (name: string, from: string, to: string) => `<linearGradient id="rosto${name}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${span} ${span}"><defs>${gradient('pelo', NORMAL.fur, NORMAL.dark)}${gradient('casco', '#a98bd6', '#6a4a9e')}</defs>${background ? `<rect x="${x}" y="${y}" width="${span}" height="${span}" fill="${background}"/>` : ''}${halo(art)}${art}</svg>`;
}

/** Silhueta de uma cor só: o Android pinta assim o ícone dos lembretes e os ícones na cor do celular. O panda ocupa 20 do quadro. */
export const drawSilhouette = (span: number) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${12 - span / 2} ${12 - span / 2} ${span} ${span}"><path fill="#fff" fill-rule="evenodd" d="M5.500 2.500a3.600 3.600 0 0 1 3.300 2 9.500 9.500 0 0 1 6.400 0 3.600 3.600 0 1 1 5 4.700A9 9 0 0 1 21 13c0 5-4 8.500-9 8.500S3 18 3 13a9 9 0 0 1 .8-3.800A3.600 3.600 0 0 1 5.500 2.500ZM8 10.200c-1.600 0-2.900 1.600-2.700 3.300.2 1.500 1.700 1.900 2.900.900 1-.8 1.900-1.900 1.700-2.900-.1-.8-.9-1.300-1.900-1.300Zm8 0c-1 0-1.800.5-1.900 1.300-.2 1 .7 2.100 1.700 2.900 1.200 1 2.700.6 2.900-.9.2-1.700-1.100-3.300-2.700-3.300Zm-4 5.300c-.9 0-1.500.4-1.500.9 0 .6.8 1.300 1.500 1.300s1.500-.7 1.500-1.300c0-.5-.6-.9-1.500-.9Z"/></svg>`;
