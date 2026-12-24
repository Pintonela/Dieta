/** Gera o alerta do fim do descanso: um pingo de água, curto como uma notificação. Toca uma vez só. Som próprio, sem licença de terceiros. */
import { mkdirSync, writeFileSync } from 'node:fs';

const RATE = 22050;
const SECONDS = 0.8;
const NOTES = [{ at: 0, hz: 987.77, hold: 0.35 }, { at: 0.05, hz: 1479.98, hold: 0.55 }];
// Timbre redondo: quase só a nota, com um brilho que some rápido.
const PARTIALS = [{ times: 1, level: 1, fade: 0.16 }, { times: 2, level: 0.12, fade: 0.05 }];

const samples = Float64Array.from({ length: RATE * SECONDS }, (_, index) => NOTES.reduce((sum, { at, hz, hold }) => {
  const time = index / RATE - at;
  if (time < 0) return sum;
  const attack = Math.min(1, time / 0.004);
  return sum + PARTIALS.reduce((note, { times, level, fade }) => note + level * Math.exp(-time / (fade * hold)) * Math.sin(2 * Math.PI * hz * times * time), 0) * attack;
}, 0));
const peak = samples.reduce((max, value) => Math.max(max, Math.abs(value)), 0);
const data = Buffer.alloc(44 + samples.length * 2);
data.write('RIFF', 0); data.writeUInt32LE(data.length - 8, 4); data.write('WAVEfmt ', 8); data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22);
data.writeUInt32LE(RATE, 24); data.writeUInt32LE(RATE * 2, 28); data.writeUInt16LE(2, 32); data.writeUInt16LE(16, 34); data.write('data', 36); data.writeUInt32LE(samples.length * 2, 40);
// O fim desce até o silêncio, para não estalar.
samples.forEach((value, index) => data.writeInt16LE(Math.round((value / peak) * 0.85 * 32767 * Math.min(1, (samples.length - index) / (RATE * 0.2))), 44 + index * 2));
const folder = new URL('../assets/sounds/', import.meta.url);
mkdirSync(folder, { recursive: true });
writeFileSync(new URL('descanso.wav', folder), data);
