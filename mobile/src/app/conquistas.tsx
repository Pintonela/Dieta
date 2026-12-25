import { router } from 'expo-router';
import { useEffect } from 'react';
import { Text, View } from 'react-native';

import { IconBadge } from '@/components/icon-badge';
import { Button, Card, LinkButton, Muted, Screen, StateCard, useStyles } from '@/components/ui';
import { keepSeen } from '@/data/snapshot-storage';
import { useAchievements } from '@/data/use-achievements';
import { badgeId, earnedIds, stepName, TOTAL } from '@/domain/achievements';
import { themed, radius, spacing, useColors } from '@/theme';

const close = () => (router.canGoBack() ? router.back() : router.replace('/evolucao'));

export default function AchievementsScreen() {
  const ui = useStyles();
  const local = useLocal();
  const colors = useColors();
  const { standings, seen } = useAchievements();
  const earned = standings ? earnedIds(standings) : [];
  const key = earned.join();
  useEffect(() => {
    if (!seen || !key) return;
    const all = [...new Set([...seen, ...key.split(',')])];
    if (all.length > seen.length) keepSeen(JSON.stringify(all)).catch(() => {});
  }, [key, seen]);
  return (
    <Screen title="Conquistas" subtitle="Pela constância, nunca pelo peso" mood={earned.length ? 'festa' : undefined} onBack={close}>
      {standings ? (
        <>
          <Card>
            <Text style={ui.big}>{earned.length} <Text style={ui.unit}>de {TOTAL} conquistas</Text></Text>
            <Muted>O que você ganhou não se perde, mesmo parando uns dias.</Muted>
          </Card>
          {standings.map((family) => {
            const { id, title, icon, steps, count, next, path } = family;
            return (
              <Card key={id}>
                <View style={ui.row}>
                  <IconBadge icon={icon as Parameters<typeof IconBadge>[0]['icon']} />
                  <View style={ui.rowLabel}>
                    <Text accessibilityRole="header" style={ui.cardTitle}>{title}</Text>
                    <Text style={ui.small}>{next ? `${next - count === 1 ? 'Falta' : 'Faltam'} ${stepName(family, next - count)} para a próxima` : 'Você completou todas!'}</Text>
                  </View>
                </View>
                <View style={ui.barTrack}><View style={[ui.barFill, { backgroundColor: colors.progress, width: `${next ? Math.min(100, (count / next) * 100) : 100}%` }]} /></View>
                <View style={local.badges}>
                  {steps.map((step) => {
                    const on = count >= step;
                    return (
                      <View key={step} accessible accessibilityLabel={`${stepName(family, step)}: ${on ? 'conquistada' : 'ainda não'}${on && seen && !seen.includes(badgeId(id, step)) ? ', nova' : ''}`} style={[local.badge, on && local.on]}>
                        <Text maxFontSizeMultiplier={1.2} style={[local.number, on && local.numberOn]}>{step}</Text>
                      </View>
                    );
                  })}
                </View>
                {count ? null : <Button variant="quiet" label="Começar" onPress={() => router.navigate(path)} />}
              </Card>
            );
          })}
        </>
      ) : <StateCard text="Para ver as suas conquistas, busque os dados da nuvem em Mais." />}
      <LinkButton label="Voltar" onPress={close} />
    </Screen>
  );
}

const useLocal = themed((colors) => ({
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  badge: { minWidth: 48, height: 48, paddingHorizontal: spacing.sm, alignItems: 'center', justifyContent: 'center', borderRadius: radius.lg, borderWidth: 2, borderColor: colors.track },
  on: { backgroundColor: colors.action, borderColor: colors.action },
  number: { color: colors.muted, fontSize: 17, fontWeight: '700', fontVariant: ['tabular-nums'] },
  numberOn: { color: colors.onAction, fontWeight: '800' },
}));
