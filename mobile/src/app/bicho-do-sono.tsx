import { router } from 'expo-router';
import { Text, View } from 'react-native';

import { AnimalPicture, NightsChart } from '@/components/sleep-animal';
import { Card, More, Muted, Row, Screen, StateCard, useStyles } from '@/components/ui';
import { useOrbe } from '@/data/orbe-provider';
import { useHealth } from '@/data/use-health';
import { sleepText } from '@/domain/health';
import { formatDate } from '@/domain/orbe-state';
import { ANIMALS, animalWeeks, sleepAnimal } from '@/domain/sleep-animal';
import { spacing } from '@/theme';

const close = () => (router.canGoBack() ? router.back() : router.replace('/relogio'));
const short = (date: string) => formatDate(date).slice(0, 5);

/** O padrão de sono em um bicho, com o histórico das semanas. Lido do relógio na hora; nada é gravado. */
export default function SleepAnimalScreen() {
  const ui = useStyles();
  const { snapshot } = useOrbe();
  const { status, days, failed, refresh } = useHealth();
  const age = snapshot?.measurements[0]?.body?.age ?? null;
  const ready = status === 'ready' && days;
  const { pattern, missing, reasons, findings } = sleepAnimal(ready ? days : [], age);
  return (
    <Screen title="Seu bicho do sono" subtitle="O jeito como você dorme" onBack={close}>
      {failed && !days ? <StateCard text="Não consegui ler o relógio agora." action="Tentar de novo" onPress={() => void refresh()} />
        : status === null || (status === 'ready' && !days) ? <StateCard busy text="Lendo o seu relógio…" />
          : !ready ? <StateCard text="Ligue o relógio para descobrir o seu bicho do sono." action="Ver o relógio" onPress={() => router.replace('/relogio')} /> : (
            <>
              {failed ? <Muted>Não consegui atualizar agora. Estas são as últimas noites que li.</Muted> : null}
              {pattern ? (
                <>
                  <Card>
                    <View style={{ alignItems: 'center', gap: spacing.sm }}>
                      <AnimalPicture id={pattern.animal.id} size={184} />
                      <Text accessibilityRole="header" style={ui.big}>{pattern.animal.name}</Text>
                      <Text style={[ui.body, ui.centered]}>{pattern.animal.about}</Text>
                    </View>
                  </Card>
                  <Card title={`Por que você é ${pattern.animal.name}`}>
                    {reasons.map((reason) => <Text key={reason} style={ui.body}>{reason}</Text>)}
                  </Card>
                  <Card title="O que as suas noites mostram">
                    {findings.map(({ title, value, text, good }) => (
                      <View key={title} style={{ gap: spacing.xs }}>
                        <Row label={title} detail={good === null ? undefined : good ? 'Está bom' : 'Dá para melhorar'} value={value} />
                        <Text style={ui.muted}>{text}</Text>
                      </View>
                    ))}
                    <Text style={ui.small}>O relógio erra mais nas fases do sono. Use como ideia geral.</Text>
                  </Card>
                  <Card title="Uma ideia para você"><Text style={ui.body}>{pattern.animal.tip}</Text></Card>
                  <Card title="O seu padrão">
                    <Muted>{`Média das suas ${pattern.nights} últimas noites medidas`}</Muted>
                    <Row label="Tempo de sono" value={sleepText(pattern.minutes)} />
                    <Row label="Dorme perto das" value={pattern.bed} />
                    <Row label="Acorda perto das" value={pattern.wake} />
                    <Row label="Distância do horário de sempre" value={`${pattern.swing} min`} />
                    {pattern.efficiency === null ? null : <Row label="Tempo dormindo na cama" value={`${Math.round(pattern.efficiency * 100)}%`} />}
                  </Card>
                </>
              ) : <StateCard text={`${missing === 1 ? 'Falta 1 noite' : `Faltam ${missing} noites`} com o relógio para eu descobrir o seu bicho.`} />}
              <Card title="Suas últimas 7 noites"><NightsChart days={days.slice(-7)} /></Card>
              <Card title="Histórico">
                {animalWeeks(days, age).map(({ from, to, pattern: week }) => (
                  <View key={from} style={ui.row}>
                    {week ? <AnimalPicture id={week.animal.id} size={52} /> : null}
                    <View style={ui.rowLabel}><Row label={week?.animal.name ?? 'Poucas noites medidas'} detail={`${short(from)} a ${short(to)}`} value={week ? sleepText(week.minutes) : '—'} /></View>
                  </View>
                ))}
                <Muted>O Android deixa ver só os últimos 30 dias.</Muted>
              </Card>
              <Card title="Conheça todos">
                {ANIMALS.map(({ id, name, short: text }) => (
                  <View key={id} style={ui.row}>
                    <AnimalPicture id={id} size={60} off={pattern?.animal.id !== id} />
                    <View style={ui.rowLabel}><Text style={ui.value}>{name}{pattern?.animal.id === id ? ' · você' : ''}</Text><Text style={ui.small}>{text}</Text></View>
                  </View>
                ))}
              </Card>
              <Card>
                <More label="Como o bicho é escolhido?">
                  <Muted>Uso as suas 7 últimas noites medidas, dentro de 2 semanas. Primeiro vejo se você dorme pouco. Depois, se acorda muito. Depois, se o sono fica, em média, a mais de 40 minutos do seu horário de sempre. Se nada disso acontece, vale o horário: cedo, comum ou tarde.</Muted>
                  <Muted>É uma brincadeira do Norbi para entender o seu sono, e não um teste médico. Se o sono ruim continuar por semanas, ou se você roncar muito e acordar sem ar, procure um médico.</Muted>
                </More>
              </Card>
            </>
          )}
    </Screen>
  );
}
