import { View } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';

import { useColors } from '@/theme';

/** `oi` recebe, `forte` treina, `festa` comemora, `duvida` pergunta ou avisa, `dorme` espera, `bravo` e `gelado` sentem falta da pessoa. */
export type Mood = 'oi' | 'forte' | 'festa' | 'duvida' | 'dorme' | 'bravo' | 'gelado';
/** O broto cresce com a constância: 1 começando, 2 firme, 3 florido. */
export type Growth = 1 | 2 | 3;

const INK = '#1a1226';
const BODY = '#4f9df0';
const SHADE = '#2c6fc0';
/** A cor muda junto: o humor precisa ser visto de longe e em tamanho pequeno. */
const SKIN: Partial<Record<Mood, { body: string; shade: string }>> = { bravo: { body: '#f2705c', shade: '#c2402f' }, gelado: { body: '#bfe6f7', shade: '#7fb9d8' } };
const ICE = '#eefaff';
const LEAF = '#4fc38a';
const LEAF_DARK = '#2f9e6c';
const HEART = '#ff7d8e';

/** Norbi, o mascote: um kettlebell (treino) com coração (saúde) e um broto que cresce (longo prazo). O leitor de tela passa direto. */
export function Norbi({ mood = 'oi', size = 72, growth = 2 }: { mood?: Mood; size?: number; growth?: Growth }) {
  const colors = useColors();
  const closed = mood === 'festa' || mood === 'dorme';
  const { body, shade } = SKIN[mood] ?? { body: BODY, shade: SHADE };
  return (
    <View aria-hidden importantForAccessibility="no-hide-descendants" style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox="0 0 120 120">
        <Sprout growth={growth} sleepy={mood === 'dorme' || mood === 'gelado'} />
        <Ellipse cx={46} cy={113} rx={11} ry={5} fill={shade} />
        <Ellipse cx={74} cy={113} rx={11} ry={5} fill={shade} />
        <Arms mood={mood} color={shade} />
        {/* Alça do kettlebell. */}
        <Path d="M33 66 L38 37 Q39.5 29 48 29 L72 29 Q80.5 29 82 37 L87 66" fill="none" stroke={colors.mascot} strokeWidth={10} strokeLinecap="round" strokeLinejoin="round" />
        <Path d="M60 52 C83 52 97 64 97 82 C97 102 83 113 60 113 C37 113 23 102 23 82 C23 64 37 52 60 52 Z" fill={body} />
        <Path d="M92 66 C95 71 97 76 97 82 C97 102 83 113 60 113 C48 113 38 109 32 103 C62 109 89 98 92 66 Z" fill={shade} opacity={0.5} />
        <Ellipse cx={36} cy={67} rx={6} ry={3.5} fill="#ffffff" opacity={0.35} transform="rotate(-45 36 67)" />
        {closed ? (
          <Path d={mood === 'festa' ? 'M39 75 Q46 66 53 75 M67 75 Q74 66 81 75' : 'M39 72 Q46 79 53 72 M67 72 Q74 79 81 72'} fill="none" stroke={INK} strokeWidth={4} strokeLinecap="round" />
        ) : (
          <>
            <Ellipse cx={46} cy={72} rx={7.5} ry={8.5} fill="#ffffff" />
            <Ellipse cx={74} cy={72} rx={7.5} ry={8.5} fill="#ffffff" />
            <Circle cx={47.5} cy={73} r={4.8} fill={INK} />
            <Circle cx={72.5} cy={73} r={4.8} fill={INK} />
            <Circle cx={49.2} cy={71} r={1.7} fill="#ffffff" />
            <Circle cx={74.2} cy={71} r={1.7} fill="#ffffff" />
          </>
        )}
        {mood === 'bravo' ? (
          <>
            <Path d="M36 57 L54 66 M84 57 L66 66" stroke={INK} strokeWidth={5.5} strokeLinecap="round" />
            {/* Fumacinha dos dois lados. */}
            <Path d="M17 46 q-6 -4 -2 -9 q4 -5 -1 -9 M103 46 q6 -4 2 -9 q-4 -5 1 -9" fill="none" stroke={colors.text} strokeWidth={3.5} strokeLinecap="round" />
          </>
        ) : null}
        {mood === 'gelado' ? (
          <>
            {/* Gelo escorrendo da alça e pálpebras pesadas. */}
            <Path d="M37 27 H83 L80 41 L76 31 L71 46 L66 31 L60 40 L54 31 L49 46 L44 31 L40 41 Z" fill={ICE} stroke={shade} strokeWidth={1.5} strokeLinejoin="round" />
            <Path d="M37 70 Q46 58 55 70 Z M65 70 Q74 58 83 70 Z" fill={shade} />
            <Path d="M12 50 v14 M6 53.5 l12 7 M18 53.5 l-12 7 M108 34 v14 M102 37.5 l12 7 M114 37.5 l-12 7" stroke={ICE} strokeWidth={2.5} strokeLinecap="round" />
          </>
        ) : null}
        {mood === 'forte' ? <Path d="M38 61 L52 64 M82 61 L68 64" stroke={INK} strokeWidth={4} strokeLinecap="round" /> : null}
        {mood === 'duvida' ? <Path d="M39 60 L52 60 M68 58 Q75 53 81 57" fill="none" stroke={INK} strokeWidth={3.5} strokeLinecap="round" /> : null}
        <Mouth mood={mood} />
        <Path d="M60 106 C49 99 50 91 55.5 91 C58 91 59.5 92.8 60 94.2 C60.5 92.8 62 91 64.5 91 C70 91 71 99 60 106 Z" fill={mood === 'bravo' ? '#ffd3d8' : HEART} />
        {mood === 'festa' ? <Path d="M12 40 v10 M7 45 h10 M108 34 v12 M102 40 h12" stroke={colors.mascot} strokeWidth={3} strokeLinecap="round" /> : null}
        {mood === 'dorme' ? <Path d="M92 40 h9 l-9 10 h9 M106 24 h7 l-7 8 h7" fill="none" stroke={colors.mascot} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" /> : null}
      </Svg>
    </View>
  );
}

function Sprout({ growth, sleepy }: { growth: Growth; sleepy: boolean }) {
  const colors = useColors();
  return (
    // O broto nasce em cima da alça.
    <G transform={sleepy ? 'rotate(16 60 26)' : undefined}>
      <Path d={growth === 1 ? 'M60 27 L60 20' : 'M60 27 Q58 18 60 10'} fill="none" stroke={LEAF_DARK} strokeWidth={4} strokeLinecap="round" />
      <Path d="M60 24 C51 25 42 20 40 11 C50 9 59 14 60 24 Z" fill={LEAF} />
      <Path d="M60 24 C69 25 78 20 80 11 C70 9 61 14 60 24 Z" fill={LEAF_DARK} />
      {growth === 2 ? <Path d="M60 14 C54 10 54 5 60 1 C66 5 66 10 60 14 Z" fill={LEAF} /> : null}
      {growth === 3 ? (
        <>
          {[0, 72, 144, 216, 288].map((turn) => <Ellipse key={turn} cx={60} cy={4.6} rx={3.8} ry={4.4} fill={colors.mascot} transform={`rotate(${turn} 60 10)`} />)}
          <Circle cx={60} cy={10} r={3.4} fill={HEART} />
        </>
      ) : null}
    </G>
  );
}

function Mouth({ mood }: { mood: Mood }) {
  if (mood === 'bravo') return <Path d="M52 87 Q60 78 68 87" fill="none" stroke={INK} strokeWidth={4} strokeLinecap="round" />;
  if (mood === 'gelado') return <Path d="M50 83 l4 -3 l4 4 l4 -4 l4 4 l4 -3" fill="none" stroke={INK} strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" />;
  if (mood === 'festa' || mood === 'oi') return <Path d="M54 79 Q60 88 66 79 Z" fill={INK} stroke={INK} strokeWidth={2} strokeLinejoin="round" />;
  return <Path d={mood === 'forte' ? 'M53 81 Q60 86 67 81' : mood === 'duvida' ? 'M55 83 Q61 79 66 83' : 'M56 82 Q60 85 64 82'} fill="none" stroke={INK} strokeWidth={3.5} strokeLinecap="round" />;
}

function Arms({ mood, color }: { mood: Mood; color: string }) {
  const colors = useColors();
  const arm = { fill: 'none', stroke: color, strokeWidth: 9, strokeLinecap: 'round' } as const;
  if (mood === 'bravo') return <Path d="M27 78 L10 88 L26 98 M93 78 L110 88 L94 98" {...arm} strokeLinejoin="round" />;
  if (mood === 'gelado') return <Path d="M27 82 Q16 94 32 98 M93 82 Q104 94 88 98" {...arm} />;
  if (mood === 'dorme') return <Path d="M27 84 Q18 90 20 98 M93 84 Q102 90 100 98" {...arm} />;
  if (mood === 'duvida') return <Path d="M27 84 Q18 90 20 98 M92 86 Q106 84 98 68" {...arm} />;
  if (mood === 'oi') return <Path d="M27 84 Q18 90 20 98 M92 78 Q108 74 107 56" {...arm} />;
  if (mood === 'festa') return <Path d="M28 78 Q12 74 13 58 M92 78 Q108 74 107 58" {...arm} />;
  return (
    <>
      <Path d="M28 80 Q12 80 13 62 M92 80 Q108 80 107 62" {...arm} />
      {[13, 107].map((x) => (
        <G key={x}>
          <Rect x={x - 9} y={53} width={18} height={4} rx={2} fill={colors.text} />
          <Rect x={x - 12} y={46} width={7} height={18} rx={2.5} fill={colors.mascot} />
          <Rect x={x + 5} y={46} width={7} height={18} rx={2.5} fill={colors.mascot} />
        </G>
      ))}
    </>
  );
}
