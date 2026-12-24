import { Vibration } from 'react-native';

/** Avisa que o descanso acabou. Só com o app aberto: com a tela bloqueada, depende de notificação, que virá no APK. */
export const alertRestOver = () => Vibration.vibrate([0, 500, 250, 500, 250, 500]);
