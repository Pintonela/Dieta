import { router } from 'expo-router';

import { StepBars } from '@/components/steps-card';
import { Alert, Button, Card, formatNumber, LinkButton, More, Muted, Row, Screen, StateCard } from '@/components/ui';
import { openHealthSettings } from '@/data/health';
import { useOrbe } from '@/data/orbe-provider';
import { useHealth } from '@/data/use-health';
import { averageOf, sleepText, stepNote, stepRange } from '@/domain/health';

const close = () => (router.canGoBack() ? router.back() : router.replace('/mais'));

/** Relógio de qualquer marca que grave no Health Connect, só para leitura. */
export default function WatchScreen() {
  const { snapshot } = useOrbe();
  const { status, days, failed, ask, refresh } = useHealth();
  const average = days && averageOf(days, 'steps');
  const sleep = days && averageOf(days, 'sleepMinutes');
  const night = days?.at(-1)?.sleepMinutes ?? null;
  const active = days?.at(-1)?.activeKcal ?? null;
  const empty = days?.every(({ steps, sleepMinutes, activeKcal }) => steps === null && sleepMinutes === null && activeKcal === null);
  return (
    <Screen title="Relógio" subtitle="Passos, sono e gasto" onBack={close}>
      <Alert>{failed ? 'Não consegui ler o relógio agora. Tente de novo.' : null}</Alert>
      {failed ? <Button variant="quiet" label="Tentar de novo" onPress={() => void refresh()} /> : status === null ? <StateCard busy text="Procurando o relógio…" /> : null}
      {status === 'off' ? <StateCard text="O relógio só pode ser lido pelo app do Norbi instalado em um celular Android. Pelo navegador e no iPhone, ainda não dá." /> : null}
      {status === 'install' ? <StateCard text="O seu celular precisa do Health Connect atualizado. Procure por ele na Play Store e depois volte aqui." /> : null}
      {status === 'ask' ? (
        <Card title="Ligar o relógio">
          <Muted>O app do seu relógio grava no Health Connect, do Android. O Norbi lê de lá passos, sono e gasto. Ele não grava nada.</Muted>
          <Muted>Esses dados ficam neste aparelho: não vão para a nuvem.</Muted>
          <Button label="Permitir a leitura" onPress={() => void ask()} />
        </Card>
      ) : null}
      {status === 'ready' && days ? (
        <>
          {empty ? <StateCard text="Ligado, mas ainda não chegou nada. Abra o app do seu relógio e ative o envio para o Health Connect." /> : null}
          <Card title="Passos">
            <StepBars days={days} />
            {average ? <Row strong label="Média por dia" detail="Sem contar hoje" value={formatNumber(average.value)} /> : null}
            {average ? <Muted>{stepNote(average.value, stepRange(snapshot?.measurements[0]?.body?.age ?? null))}</Muted> : null}
          </Card>
          <Card title="Sono">
            <Row label="Última noite" value={night === null ? 'Sem dados' : sleepText(night)} />
            <Row label="Média por noite" detail={sleep ? `${sleep.days} ${sleep.days === 1 ? 'noite' : 'noites'}` : undefined} value={sleep ? sleepText(sleep.value) : 'Sem dados'} />
          </Card>
          <Card title="Gasto em movimento">
            <Row label="Hoje, até agora" value={active === null ? 'Sem dados' : `${formatNumber(active)} kcal`} />
            <Muted>É uma estimativa do relógio. Não muda a sua dieta.</Muted>
          </Card>
        </>
      ) : null}
      {status === 'ask' || status === 'ready' ? (
        <>
          <LinkButton label="Abrir o Health Connect" onPress={openHealthSettings} />
          <More label="Não aparece nada?">
            <Muted>1. Abra o app do relógio, como Samsung Health, Mi Fitness ou Garmin Connect.</Muted>
            <Muted>2. Nas configurações dele, procure Health Connect e permita gravar passos, sono e calorias.</Muted>
            <Muted>3. Volte aqui. O que chega muda com a marca e o modelo.</Muted>
            <Muted>A faixa de passos vem de um estudo de 2022 que juntou 15 pesquisas (Paluch, PubMed 35247352). Ela varia com a idade e não é uma regra da OMS.</Muted>
          </More>
        </>
      ) : null}
      <LinkButton label="Voltar" onPress={close} />
    </Screen>
  );
}
