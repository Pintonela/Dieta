import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { DayBars, Gauge, metricColor, NightChart } from '@/components/health-charts';
import { HabitSleep } from '@/components/habit-sleep';
import { Alert, Button, Card, formatNumber, LinkButton, More, Muted, Row, Screen, StateCard, useStyles } from '@/components/ui';
import { openHealthSettings } from '@/data/health';
import { useOrbe } from '@/data/orbe-provider';
import { useHealth } from '@/data/use-health';
import { averageOf, clock, energyScore, energyTip, metricOf, scoreWord, signalsOf, sleepRange, sleepScore, sleepText, stepNote, stepRange, type HealthDay, type Metric, type Score } from '@/domain/health';
import { dayIdOf, DAYS, formatDate } from '@/domain/orbe-state';
import { useColors, themed, radius, spacing } from '@/theme';

const close = () => (router.canGoBack() ? router.back() : router.replace('/mais'));
type View3 = 'dia' | 'semana' | 'mes';
const VIEWS = [{ value: 'dia', label: 'Dia' }, { value: 'semana', label: 'Semana' }, { value: 'mes', label: 'Mês' }] as const;
const METRICS: { value: Metric; label: string }[] = [{ value: 'steps', label: 'Passos' }, { value: 'sleep', label: 'Sono' }, { value: 'energy', label: 'Energia' }, { value: 'active', label: 'Gasto' }];
const show = (metric: Metric, value: number | null) => (value === null ? 'Sem dados' : metric === 'sleep' ? sleepText(value) : `${formatNumber(value)}${metric === 'active' ? ' kcal' : ''}`);
const weekday = (date: string) => DAYS.find(({ id }) => id === dayIdOf(new Date(`${date}T12:00:00`)))!;
const dayName = (days: HealthDay[], index: number) => (index === days.length - 1 ? 'Hoje' : index === days.length - 2 ? 'Ontem' : weekday(days[index].date).name);

/** Relógio de qualquer marca que grave no Health Connect, só para leitura. */
export default function WatchScreen() {
  const { snapshot } = useOrbe();
  const { status, days, complete, failed, ask, refresh } = useHealth();
  const [view, setView] = useState<View3>('dia');
  const [picked, setPicked] = useState<string | null>(null);
  const age = snapshot?.measurements[0]?.body?.age ?? null;
  const found = days?.findIndex(({ date }) => date === picked) ?? -1;
  const index = found >= 0 ? found : (days?.length ?? 1) - 1;
  const empty = days?.every(({ steps, night, activeKcal }) => steps === null && night === null && activeKcal === null);
  const openDay = (at: number) => { setPicked(days![at].date); setView('dia'); };
  return (
    <Screen title="Seu corpo" subtitle="Energia, sono e movimento" onBack={close}>
      <Alert>{failed ? 'Não consegui ler o relógio agora. Tente de novo.' : null}</Alert>
      {failed ? <Button variant="quiet" label="Tentar de novo" onPress={() => void refresh()} /> : status === null ? <StateCard busy text="Lendo o seu relógio…" /> : null}
      {status === 'off' ? <StateCard text="O relógio só pode ser lido pelo app do Norbi instalado em um celular Android. Pelo navegador e no iPhone, ainda não dá." /> : null}
      {status === 'install' ? <StateCard text="O seu celular precisa do Health Connect atualizado. Procure por ele na Play Store e depois volte aqui." /> : null}
      {status === 'ask' ? (
        <Card title="Ligar o relógio">
          <Muted>O app do seu relógio grava no Health Connect, do Android. O Norbi lê de lá passos, sono, gasto e os sinais do corpo durante a noite. Ele não grava nada.</Muted>
          <Muted>Esses dados ficam neste aparelho: não vão para a nuvem.</Muted>
          <Button label="Permitir a leitura" onPress={() => void ask()} />
        </Card>
      ) : null}
      {status === 'ready' && days ? (
        <>
          {empty ? <StateCard text="Ligado, mas ainda não chegou nada. Abra o app do seu relógio e ative o envio para o Health Connect." /> : null}
          <Tabs label="Período" options={VIEWS} value={view} onChange={(next) => { setView(next); if (next === 'dia') setPicked(null); }} />
          {view === 'dia' ? <DayReport days={days} index={index} age={age} onMove={openDay} /> : <PeriodReport key={view} days={days} count={view === 'semana' ? 7 : days.length} age={age} onOpen={openDay} />}
          {view === 'dia' || !snapshot ? null : <HabitSleep diary={snapshot.diary} age={age} />}
          {complete ? null : (
            <Card title="Deixe as notas mais certeiras">
              <Muted>Libere batimentos, respiração, oxigênio e temperatura da pele. O Norbi compara cada noite com o seu normal.</Muted>
              <Button variant="quiet" label="Permitir os sinais do corpo" onPress={() => void ask()} />
            </Card>
          )}
        </>
      ) : null}
      {status === 'ask' || status === 'ready' ? (
        <>
          <More label="Como as notas são feitas?">
            <Muted>As notas são do Norbi. As da Samsung e de outras marcas não saem do app delas, então os números podem ser diferentes.</Muted>
            <Muted>Sono, de 100 pontos: tempo dormido vale 45, sono sem interrupção 20, horário de dormir 20 e sinais do corpo 15. As fases aparecem, mas não contam, porque os relógios erram nelas.</Muted>
            <Muted>Energia: metade é o sono da noite. O resto vem das últimas noites, do coração dormindo e do esforço de ontem, comparados com o seu normal. O que falta sai da conta.</Muted>
            <Muted>Sinais do corpo: variação do coração, respiração, oxigênio e temperatura da pele. Cada um é comparado só com as suas últimas noites. Um valor diferente em uma noite pode ser só o sensor. Se repetir ou você se sentir mal, fale com um médico.</Muted>
            <Muted>Os pesos foram escolhidos pelo Norbi. As horas de sono, a continuidade e a regularidade seguem a National Sleep Foundation (PubMed 29073412, 28346153 e 37684151).</Muted>
            <Muted>Os passos vêm de um estudo de 2022 que juntou 15 pesquisas (Paluch, PubMed 35247352). Nada aqui é diagnóstico.</Muted>
          </More>
          <More label="Não aparece nada?">
            <Muted>1. Abra o app do relógio, como Samsung Health, Mi Fitness ou Garmin Connect.</Muted>
            <Muted>2. Nas configurações dele, procure Health Connect e permita gravar passos, sono, calorias, batimentos, respiração, oxigênio e temperatura.</Muted>
            <Muted>3. Volte aqui. O que chega muda com a marca e o modelo.</Muted>
          </More>
          <LinkButton label="Abrir o Health Connect" onPress={openHealthSettings} />
        </>
      ) : null}
      <LinkButton label="Voltar" onPress={close} />
    </Screen>
  );
}

function Tabs<T extends string>({ label, options, value, onChange }: { label: string; options: readonly { value: T; label: string }[]; value: T; onChange: (value: T) => void }) {
  const local = useLocal();
  return (
    <View accessibilityLabel={label} style={local.tabs}>
      {options.map((option) => (
        <Pressable key={option.value} accessibilityRole="button" accessibilityState={{ selected: option.value === value }} onPress={() => onChange(option.value)} style={[local.tab, option.value === value && local.tabOn]}>
          <Text maxFontSizeMultiplier={1.3} style={[local.tabText, option.value === value && local.tabTextOn]}>{option.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function DayReport({ days, index, age, onMove }: { days: HealthDay[]; index: number; age: number | null; onMove: (index: number) => void }) {
  const colors = useColors();
  const ui = useStyles();
  const local = useLocal();
  const { date, steps, activeKcal, night } = days[index];
  const today = index === days.length - 1;
  const energy = energyScore(days, index, age);
  const sleep = sleepScore(days, index, age);
  const goal = stepRange(age)?.[0] ?? null;
  return (
    <>
      <View style={local.nav}>
        <Arrow label="Dia anterior" text="‹" off={index === 0} onPress={() => onMove(index - 1)} />
        <View style={local.navText}><Text accessibilityRole="header" style={ui.cardTitle}>{dayName(days, index)}</Text><Text style={ui.small}>{formatDate(date)}</Text></View>
        <Arrow label="Próximo dia" text="›" off={today} onPress={() => onMove(index + 1)} />
      </View>
      <Card key={`energia-${date}`}>
        <View accessible accessibilityLabel={energy ? `Energia: ${energy.value} de 100, ${scoreWord(energy.value)}` : 'Energia: sem dados'} style={local.hero}>
          <Gauge share={energy ? energy.value / 100 : null} size={232} color={metricColor(colors, 'energy')}>
            <Text style={local.kicker}>ENERGIA</Text>
            <Text maxFontSizeMultiplier={1.1} style={local.huge}>{energy ? energy.value : '—'}</Text>
            <Text style={ui.muted}>{energy ? scoreWord(energy.value) : 'Sem dados'}</Text>
          </Gauge>
        </View>
        {energy ? today ? <Text style={[ui.body, ui.centered]}>{energyTip(energy.value)}</Text> : null : <Muted>A energia aparece quando o relógio registra o sono da noite.</Muted>}
        {energy ? <More label="De onde vem a nota"><Parts score={energy} color={metricColor(colors, 'energy')} /></More> : null}
      </Card>
      <Card key={`sono-${date}`} title="Sono da noite">
        {night && sleep ? (
          <>
            <View style={ui.row}>
              <Gauge share={sleep.value / 100} size={104} color={metricColor(colors, 'sleep')}><Text maxFontSizeMultiplier={1.1} style={local.medium}>{sleep.value}</Text></Gauge>
              <View style={ui.rowLabel}>
                <Text style={ui.small}>Nota do sono · {scoreWord(sleep.value)}</Text>
                <Text style={local.medium}>{sleepText(night.minutes)}</Text>
                <Text style={ui.small}>Das {clock(night.from)} às {clock(night.to)}</Text>
                <Text style={ui.small}>Feita com {sleep.parts.filter(({ score }) => score !== null).length} de {sleep.parts.length} partes</Text>
              </View>
            </View>
            <NightChart night={night} />
            {night.heart === null ? null : <Row label="Coração dormindo" detail="Média da noite" value={`${night.heart} bpm`} />}
            {signalsOf(days, index).map(({ key, label, value, usual }) => <Row key={key} label={label} detail={usual ? `O seu normal: ${usual}` : 'Ainda conhecendo o seu normal'} value={value} />)}
            <More label="De onde vem a nota"><Parts score={sleep} color={metricColor(colors, 'sleep')} /></More>
          </>
        ) : <Muted>O relógio não mandou o sono desta noite.</Muted>}
      </Card>
      <Card key={`passos-${date}`} title="Movimento">
        <View style={ui.row}>
          <Gauge share={steps === null || !goal ? null : steps / goal} size={104} color={metricColor(colors, 'steps')}><Text maxFontSizeMultiplier={1.1} style={local.small}>{steps === null || !goal ? '—' : `${Math.round((steps / goal) * 100)}%`}</Text></Gauge>
          <View style={ui.rowLabel}>
            <Text style={ui.small}>{today ? 'Passos, até agora' : 'Passos'}</Text>
            <Text style={local.medium}>{show('steps', steps)}</Text>
            <Text style={ui.small}>{goal ? `Referência: ${formatNumber(goal)}` : 'Diga a sua idade na avaliação para ver a referência'}</Text>
          </View>
        </View>
        <Row label="Gasto em movimento" detail="Estimativa do relógio. Não muda a dieta" value={show('active', activeKcal)} />
      </Card>
    </>
  );
}

function PeriodReport({ days, count, age, onOpen }: { days: HealthDay[]; count: number; age: number | null; onOpen: (index: number) => void }) {
  const colors = useColors();
  const ui = useStyles();
  const local = useLocal();
  const [metric, setMetric] = useState<Metric>('steps');
  const start = days.length - count;
  const [selected, setSelected] = useState(count - 1);
  const values = days.slice(start).map((_, at) => metricOf(days, start + at, metric, age));
  const known = values.filter((value) => value !== null);
  const average = averageOf(days, metric, age, [start, days.length]);
  const previous = count === 7 ? averageOf(days, metric, age, [start - 7, start]) : null;
  const change = average && previous ? average.value - previous.value : null;
  const range = stepRange(age);
  const goal = metric === 'steps' ? range?.[0] ?? null : metric === 'sleep' ? sleepRange(age)[0] : null;
  const best = known.length && metric !== 'active' ? values.indexOf(Math.max(...known)) : -1;
  const label = METRICS.find(({ value }) => value === metric)!.label;
  const name = (at: number) => `${dayName(days, start + at)}${start + at >= days.length - 2 ? '' : `, ${formatDate(days[start + at].date).slice(0, 5)}`}`;
  const list = values.map((value, at) => <Row key={at} label={name(at)} value={show(metric, value)} hint="Abre o relatório do dia" onPress={() => onOpen(start + at)} />).reverse();
  return (
    <>
      <View style={local.chips}>
        {METRICS.map((option) => {
          const on = option.value === metric;
          const color = metricColor(colors, option.value);
          return (
            <Pressable key={option.value} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => setMetric(option.value)} style={[local.chip, on && { borderColor: color, backgroundColor: colors.cardElevated }]}>
              <View style={[local.dot, { backgroundColor: color }]} /><Text maxFontSizeMultiplier={1.3} style={[ui.body, on && local.chipOn]}>{option.label}</Text>
            </Pressable>
          );
        })}
      </View>
      <Card>
        <View>
          <Text style={local.kicker}>MÉDIA POR {metric === 'sleep' ? 'NOITE' : 'DIA'}</Text>
          <Text maxFontSizeMultiplier={1.2} style={local.big}>{show(metric, average?.value ?? null)}</Text>
          <Text style={ui.small}>{average ? `${average.days} ${average.days === 1 ? 'dia com dado' : 'dias com dados'}${metric === 'steps' || metric === 'active' ? ', sem contar hoje' : ''}` : 'Ainda não há dados neste período'}</Text>
          {change === null ? null : <Text style={ui.muted}>{change === 0 ? 'Igual aos 7 dias anteriores' : `${show(metric, Math.abs(change))} ${change > 0 ? 'a mais' : 'a menos'} que nos 7 dias anteriores`}</Text>}
        </View>
        <DayBars values={values} selected={selected} onSelect={setSelected} color={metricColor(colors, metric)} goal={goal}
          labels={count === 7 ? days.slice(start).map(({ date }) => weekday(date).short) : [formatDate(days[start].date).slice(0, 5), formatDate(days[start + Math.floor(count / 2)].date).slice(0, 5), 'Hoje']}
          summary={`${label} por dia. ${average ? `Média: ${show(metric, average.value)}.` : 'Sem dados.'} Os valores estão na lista abaixo.`} />
        <Row label={name(selected)} value={show(metric, values[selected])} hint="Abre o relatório do dia" onPress={() => onOpen(start + selected)} />
        {goal ? <Muted>{metric === 'steps' ? 'Linha tracejada: começo da faixa dos estudos para a sua idade.' : `Linha tracejada: ${goal / 60} h, o começo da referência de sono.`}</Muted> : null}
        {metric === 'steps' && average ? <Muted>{stepNote(average.value, range)}</Muted> : null}
      </Card>
      <Card title="Resumo do período">
        {best >= 0 ? <Row label={metric === 'sleep' ? 'Noite mais longa' : 'Melhor dia'} detail={name(best)} value={show(metric, values[best])} /> : null}
        {goal && known.length ? <Row label={metric === 'sleep' ? 'Noites na referência ou acima' : 'Dias na referência ou acima'} value={`${known.filter((value) => value >= goal).length} de ${known.length}`} /> : null}
        {metric === 'steps' || metric === 'active' ? <Row label="Total" detail={`Soma de ${known.length} ${known.length === 1 ? 'dia' : 'dias'} com dados`} value={known.length ? show(metric, known.reduce((sum, value) => sum + value, 0)) : 'Sem dados'} /> : null}
        <Row label="Dias sem dados" value={String(values.length - known.length)} />
      </Card>
      {count === 7 ? <Card title="Dia a dia">{list}</Card> : <Card><More label="Ver dia a dia">{list}</More></Card>}
    </>
  );
}

function Parts({ score, color }: { score: Score; color: string }) {
  const ui = useStyles();
  return score.parts.map(({ label, detail, score: value }) => (
    <View key={label} style={{ gap: spacing.xs }}>
      <Row label={label} detail={detail} value={value === null ? 'Fora da conta' : String(value)} />
      {value === null ? null : <View style={ui.barTrack}><View style={[ui.barFill, { backgroundColor: color, width: `${value}%` }]} /></View>}
    </View>
  ));
}

function Arrow({ label, text, off, onPress }: { label: string; text: string; off: boolean; onPress: () => void }) {
  const local = useLocal();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: off }} disabled={off} onPress={onPress} style={({ pressed }) => [local.arrow, (off || pressed) && { opacity: off ? 0.3 : 0.7 }]}>
      <Text maxFontSizeMultiplier={1} style={local.arrowText}>{text}</Text>
    </Pressable>
  );
}

const useLocal = themed((colors) => ({
  tabs: { flexDirection: 'row', backgroundColor: colors.card, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: spacing.xs },
  tab: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm },
  tabOn: { backgroundColor: colors.action },
  tabText: { color: colors.muted, fontSize: 17, fontWeight: '600' },
  tabTextOn: { color: colors.onAction, fontWeight: '800' },
  nav: { flexDirection: 'row', alignItems: 'center' },
  navText: { flex: 1, alignItems: 'center' },
  arrow: { width: 52, height: 52, borderRadius: 26, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  arrowText: { color: colors.goldSoft, fontSize: 30, lineHeight: 34 },
  hero: { alignItems: 'center' },
  kicker: { color: colors.goldSoft, fontSize: 14, fontWeight: '700', letterSpacing: 2 },
  huge: { color: colors.text, fontSize: 76, lineHeight: 84, fontWeight: '200', fontVariant: ['tabular-nums'] },
  big: { color: colors.text, fontSize: 42, lineHeight: 52, fontWeight: '300', fontVariant: ['tabular-nums'] },
  medium: { color: colors.text, fontSize: 28, fontWeight: '700', fontVariant: ['tabular-nums'] },
  small: { color: colors.text, fontSize: 22, fontWeight: '700', fontVariant: ['tabular-nums'] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: { flexGrow: 1, flexBasis: '45%', minHeight: 48, paddingHorizontal: spacing.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, borderRadius: 24, borderWidth: 1, borderColor: colors.track, backgroundColor: colors.card },
  chipOn: { fontWeight: '700' },
  dot: { width: 10, height: 10, borderRadius: 5 },
}));
