import { SymbolView, type SymbolViewProps } from '@/components/symbol';
import { View } from 'react-native';

import { useColors, type Colors } from '@/theme';

/** Cada assunto tem a sua cor, em todas as telas. O que não está aqui usa o dourado. */
const TONES: Record<string, keyof Colors> = {
  fitness_center: 'carbs', play_arrow: 'carbs', bar_chart: 'carbs', list_alt: 'carbs', trending_up: 'carbs', tune: 'carbs',
  restaurant: 'protein', shopping_cart: 'protein', spa: 'protein', menu_book: 'protein', swap_horiz: 'protein',
  photo_camera: 'fiber', photo_library: 'fiber', watch: 'fiber', straighten: 'fiber',
};

/** Ícone dentro de um quadrado suave na cor do assunto. */
export function IconBadge({ icon, size = 48 }: { icon: SymbolViewProps['name']; size?: number }) {
  const colors = useColors();
  const name = typeof icon === 'object' ? icon.android : icon;
  const color = colors[TONES[name ?? ''] ?? 'goldSoft'];
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.32, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', backgroundColor: `${color}24`, borderWidth: 1, borderColor: `${color}55` }}>
      <SymbolView name={icon} tintColor={color} size={size * 0.56} />
    </View>
  );
}
