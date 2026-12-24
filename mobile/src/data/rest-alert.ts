import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { Platform, Vibration } from 'react-native';

/** Vibra e pausa, como o celular tocando. */
const PATTERN = [0, 500, 700];
/** O aviso dura 0,8 segundo. */
const SOUND = 1000;
let player: AudioPlayer | null = null;
let buzzing: ReturnType<typeof setInterval> | undefined;
let quiet: ReturnType<typeof setTimeout> | undefined;

/** Deixa o som pronto para a próxima vez e devolve o volume da música. */
function hush() {
  try {
    player?.pause();
    player?.seekTo(0).catch(() => {});
  } catch {
    // Nada tocando.
  }
}

/** O navegador não repete a vibração sozinho, e muitos nem vibram. */
function vibrate() {
  if (Platform.OS !== 'web') return Vibration.vibrate(PATTERN, true);
  const buzz = () => navigator.vibrate?.(PATTERN[1]);
  clearInterval(buzzing);
  buzz();
  buzzing = setInterval(buzz, PATTERN[1] + PATTERN[2]);
}

/**
 * Toca uma vez, como uma notificação, e vibra até `stopRestAlarm`. A música da pessoa abaixa só durante o aviso.
 * Só com o app aberto: com a tela bloqueada, depende de notificação, que virá no APK.
 */
export function startRestAlarm() {
  vibrate();
  try {
    if (!player) {
      setAudioModeAsync({ interruptionMode: 'duckOthers' }).catch(() => {});
      player = createAudioPlayer(require('../../assets/sounds/descanso.wav'));
    }
    player.play();
    clearTimeout(quiet);
    quiet = setTimeout(hush, SOUND);
  } catch {
    // Sem som, a vibração e o aviso na tela continuam.
  }
}

export function stopRestAlarm() {
  clearInterval(buzzing);
  clearTimeout(quiet);
  Vibration.cancel();
  hush();
}
