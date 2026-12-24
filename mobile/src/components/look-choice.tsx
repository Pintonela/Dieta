import { Choice } from '@/components/form';
import { LOOKS, setLook, useLook, type Look } from '@/theme';

/** Claro, escuro ou igual ao celular. A tela muda na hora. */
export function LookChoice() {
  return <Choice required label="Toque para ver na hora" options={LOOKS} value={useLook()} onChange={(value) => setLook(value as Look)} />;
}
