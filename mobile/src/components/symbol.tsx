import { SymbolView as Base, type SymbolViewProps } from 'expo-symbols';
import { useWindowDimensions } from 'react-native';

export type { SymbolViewProps };

/** No Android, o ícone é uma letra e cresceria com a letra do celular, dentro de uma caixa fixa: sairia cortado. Aqui ele mantém o tamanho pedido. */
export function SymbolView({ size = 24, style, ...props }: Omit<SymbolViewProps, 'size'> & { size?: number }) {
  const { fontScale } = useWindowDimensions();
  return <Base {...props} size={size / Math.max(1, fontScale)} style={[{ width: size, height: size }, style]} />;
}
