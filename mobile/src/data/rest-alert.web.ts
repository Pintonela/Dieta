/** Três toques curtos no navegador. */
export function alertRestOver() {
  try {
    navigator.vibrate?.([500, 250, 500]);
    const audio = new AudioContext();
    [0, 0.3, 0.6].forEach((delay) => {
      const tone = audio.createOscillator();
      tone.frequency.value = 880;
      tone.connect(audio.destination);
      tone.start(audio.currentTime + delay);
      tone.stop(audio.currentTime + delay + 0.15);
    });
    setTimeout(() => audio.close().catch(() => {}), 1500);
  } catch {
    // Sem som, o aviso na tela continua.
  }
}
