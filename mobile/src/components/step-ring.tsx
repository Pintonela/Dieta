import { SymbolView } from '@/components/symbol';
import { useState } from 'react';
import { Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { metricColor, useSweep } from '@/components/health-charts';
import { Stepper } from '@/components/stepper';
import { Button, formatNumber, LinkButton, Muted, useStyles } from '@/components/ui';
import { healthPartial } from '@/data/health';
import { useStepGoal } from '@/data/step-goal';
import { STEP_GOAL } from '@/domain/health';
import { useColors, themed, spacing } from '@/theme';

/** Anel que se fecha quando a meta é batida, com as pegadas no meio. */
export function StepRing({ steps, goal, size }: { steps: number | null; goal: number | null; size: number }) {
  const colors = useColors();
  const local = useLocal();
  const big = size > 140;
  const color = metricColor(colors, 'steps');
  const share = useSweep(steps === null || !goal ? 0 : Math.min(1, steps / goal));
  const done = steps !== null && goal !== null && steps >= goal;
  const line = big ? 16 : 9;
  const reach = (size - line) / 2;
  const around = 2 * Math.PI * reach;
  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size}>
        <Circle cx={size / 2} cy={size / 2} r={reach} fill="none" stroke={colors.track} strokeWidth={line} />
        {share > 0 ? <Circle cx={size / 2} cy={size / 2} r={reach} fill="none" stroke={color} strokeWidth={line} strokeLinecap="round" strokeDasharray={[around * share, around]} transform={`rotate(-90 ${size / 2} ${size / 2})`} /> : null}
      </Svg>
      <View style={local.middle}>
        <SymbolView name={done ? { ios: 'checkmark', android: 'check', web: 'check' } : { ios: 'shoeprints.fill', android: 'footprint', web: 'footprint' }} tintColor={color} size={big ? 44 : 22} />
        <Text maxFontSizeMultiplier={1.1} style={big ? local.big : local.number}>{steps === null ? '—' : formatNumber(steps)}</Text>
        {big ? <Text maxFontSizeMultiplier={1.2} style={local.of}>{goal ? `de ${formatNumber(goal)}` : 'passos'}</Text> : null}
      </View>
    </View>
  );
}

/** O dia em passos: anel, quanto falta e a meta, que a pessoa muda aqui mesmo. */
export function StepsToday({ steps, today = true }: { steps: number | null; today?: boolean }) {
  const ui = useStyles();
  const { goal, chosen, choose } = useStepGoal();
  const [open, setOpen] = useState(false);
  const value = goal ?? STEP_GOAL.first;
  const left = goal !== null && steps !== null ? goal - steps : null;
  const text = steps === null ? healthPartial() ? 'Não consegui ler os passos agora. Volte em alguns minutos.' : 'O relógio não mandou os passos deste dia.' : left === null ? null : left <= 0 ? 'Meta batida. Muito bem!' : today ? `Faltam ${formatNumber(left)} passos para a sua meta.` : `Ficaram faltando ${formatNumber(left)} passos.`;
  return (
    <View style={{ alignItems: 'center', gap: spacing.sm }}>
      <View accessible accessibilityLabel={`${steps === null ? 'Passos: sem dados' : `${formatNumber(steps)} passos${today ? ', até agora' : ''}`}${goal ? `. Meta: ${formatNumber(goal)}` : ''}`}>
        <StepRing steps={steps} goal={goal} size={188} />
      </View>
      {text ? <Text style={[ui.body, ui.centered]}>{text}</Text> : null}
      {open ? (
        <View style={{ alignSelf: 'stretch', gap: spacing.sm }}>
          <Stepper label={`${STEP_GOAL.step} passos`} value={formatNumber(value)} canLess={value > STEP_GOAL.least} canMore={value < STEP_GOAL.most} onLess={() => choose(Math.max(STEP_GOAL.least, value - STEP_GOAL.step))} onMore={() => choose(Math.min(STEP_GOAL.most, value + STEP_GOAL.step))} />
          <Muted>Escolha uma meta que caiba no seu dia. Um pouco a mais a cada semana já ajuda. Ela fica guardada neste aparelho.</Muted>
          {chosen === null ? null : <Button variant="quiet" label="Usar a sugestão do Norbi" onPress={() => choose(null)} />}
          <LinkButton label="Pronto" onPress={() => setOpen(false)} />
        </View>
      ) : <LinkButton label={goal ? 'Mudar a minha meta' : 'Escolher a minha meta'} onPress={() => setOpen(true)} />}
    </View>
  );
}

const useLocal = themed((colors) => ({
  middle: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' },
  big: { color: colors.text, fontSize: 32, fontWeight: '800', fontVariant: ['tabular-nums'] },
  number: { color: colors.text, fontSize: 17, fontWeight: '800', fontVariant: ['tabular-nums'] },
  of: { color: colors.muted, fontSize: 16 },
}));
