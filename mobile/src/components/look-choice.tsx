import { Choice } from '@/components/form';
import { Muted } from '@/components/ui';
import { LOOKS, setLook, useLook, type Look } from '@/theme';

/** Claro, escuro ou igual ao celular. A tela muda na hora. */
export function LookChoice() {
  return <><Choice required label="Toque para ver na hora" options={LOOKS} value={useLook()} onChange={(value) => setLook(value as Look)} /><Muted>{process.env.EXPO_OS === 'web' ? 'Quer letras maiores? Aproxime a tela com dois dedos ou, no computador, use Ctrl e a tecla +.' : 'Quer letras maiores? O Norbi segue o tamanho escolhido no celular: Ajustes, Tela, Tamanho da letra.'}</Muted></>;
}
