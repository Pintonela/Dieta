import type { AnimalId } from './sleep-animal.ts';

/** Desenhos próprios do Norbi, em 120 × 120. Todos dormem, com a lua atrás. */
const ink = '#1e142f';
const eyes = (y: number, gap = 17, color = ink) => [60 - gap, 60 + gap].map((x) => `<path d="M${x - 7} ${y}q7 7 14 0" fill="none" stroke="${color}" stroke-width="3.6" stroke-linecap="round"/>`).join('');
const smile = (y: number, color = ink) => `<path d="M54 ${y}q6 5 12 0" fill="none" stroke="${color}" stroke-width="3" stroke-linecap="round"/>`;
const zs = '<path d="M91 24h9l-9 10h9M103 10h6l-6 7h6" fill="none" stroke="#f3be8d" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>';

const FACES: Record<AnimalId, string> = {
  urso: `<circle cx="33" cy="42" r="13" fill="#8a5a3c"/><circle cx="87" cy="42" r="13" fill="#8a5a3c"/><circle cx="33" cy="42" r="6.5" fill="#d9a27c"/><circle cx="87" cy="42" r="6.5" fill="#d9a27c"/>
<ellipse cx="60" cy="67" rx="36" ry="33" fill="#a06c48"/><ellipse cx="60" cy="80" rx="17" ry="13" fill="#f0d3b4"/><ellipse cx="60" cy="74" rx="6" ry="4.4" fill="${ink}"/>${eyes(62)}${smile(82)}`,
  galo: `<path d="M44 37q-3-17 8-13 3-12 10-3 9-8 10 4 10-1 5 13z" fill="#e4566e"/><ellipse cx="60" cy="67" rx="33" ry="33" fill="#fff3e2"/>
<path d="M53 88q7 16 14 0z" fill="#e4566e"/><path d="M49 72l11-7 11 7-11 11z" fill="#f59a3c" stroke="#c96f1c" stroke-width="1.5" stroke-linejoin="round"/>${eyes(61, 18)}`,
  coruja: `<path d="M28 31l19 11h26l19-11-3 34H31z" fill="#6d4fa3"/><ellipse cx="60" cy="67" rx="34" ry="33" fill="#7f60b8"/><circle cx="45" cy="62" r="16" fill="#f1e7fb"/><circle cx="75" cy="62" r="16" fill="#f1e7fb"/>
<path d="M54 69h12l-6 11z" fill="#f59a3c"/><path d="M44 89q5 5 10 0 6 5 12 0 5 5 10 0" fill="none" stroke="#d8c5ee" stroke-width="3" stroke-linecap="round"/>${eyes(61, 15)}`,
  macaco: `<circle cx="24" cy="65" r="12" fill="#6b4430"/><circle cx="96" cy="65" r="12" fill="#6b4430"/><circle cx="24" cy="65" r="6.5" fill="#efc5a0"/><circle cx="96" cy="65" r="6.5" fill="#efc5a0"/>
<path d="M52 34q8-13 16 0z" fill="#6b4430"/><circle cx="60" cy="66" r="34" fill="#7f5239"/><path d="M60 53c-7-9-25-5-25 9 0 8 5 11 7 16 3 11 10 16 18 16s15-5 18-16c2-5 7-8 7-16 0-14-18-18-25-9z" fill="#f2cda9"/>
<circle cx="56" cy="75" r="1.8" fill="${ink}"/><circle cx="64" cy="75" r="1.8" fill="${ink}"/>${eyes(64, 13)}${smile(83)}`,
  gato: `<path d="M29 63l-1-35 23 14h18l23-14-1 35z" fill="#8f93a8"/><path d="M34 38l11 8-10 9zM86 38l-11 8 10 9z" fill="#f2a9b7"/><ellipse cx="60" cy="68" rx="34" ry="30" fill="#a3a7bc"/>
<path d="M60 39v10M50 41l2 8M70 41l-2 8" stroke="#6c7089" stroke-width="4" stroke-linecap="round"/><path d="M56 73h8l-4 5z" fill="#e4566e"/><path d="M60 78q-5 7-10 2M60 78q5 7 10 2" fill="none" stroke="${ink}" stroke-width="2.6" stroke-linecap="round"/>
<path d="M22 72l14 3M22 83l14-3M98 72l-14 3M98 83l-14-3" stroke="#e9e4f3" stroke-width="2.4" stroke-linecap="round"/>${eyes(65)}`,
  'beija-flor': `<path d="M69 71q29-24 31-46-31 4-46 31z" fill="#3a8f80"/><path d="M60 77q31-8 41-27-31-6-49 14z" fill="#56c2a6"/><path d="M69 87l27 17-7-21z" fill="#2c7568"/><ellipse cx="58" cy="77" rx="22" ry="18" fill="#2fa87c"/><circle cx="43" cy="57" r="19" fill="#3cbd8e"/>
<path d="M33 69q9 11 23 5 0 13-11 13-13-3-12-18z" fill="#e4566e"/><path d="M25 56L3 64l23 1z" fill="#4a3c63"/><path d="M34 55q7 7 14 0" fill="none" stroke="${ink}" stroke-width="3.6" stroke-linecap="round"/>`,
};

export function drawAnimal(id: AnimalId) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><circle cx="60" cy="60" r="58" fill="#3b2d63"/><circle cx="20" cy="26" r="1.8" fill="#f3e6c8"/><circle cx="46" cy="13" r="1.4" fill="#f3e6c8"/><circle cx="106" cy="88" r="1.6" fill="#f3e6c8"/>${FACES[id]}${zs}</svg>`;
}
