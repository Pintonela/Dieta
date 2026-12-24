import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useRef, useState } from 'react';
import { Text, View } from 'react-native';

import { Alert, Button, Card, More, Muted, Row, Screen, StateCard, useStyles, WithSnapshot } from '@/components/ui';
import { buildReadScript, buildSendScript } from '@/data/cloud-workouts';
import { useCatalog, useOrbe, useTrainingRead } from '@/data/orbe-provider';
import { describeReadFailure, groupTargets, parseRoutineDetail } from '@/domain/training';
import { outcomeOf, type SendOutcome } from '@/domain/training-catalog';
import { useColors, themed, radius, spacing } from '@/theme';

const close = () => (router.canGoBack() ? router.back() : router.replace('/rotinas'));
/** Volta para as rotinas e pede a leitura de novo. */
const finish = () => router.dismissTo({ pathname: '/rotinas', params: { changed: String(Date.now()) } });

const MESSAGES: Partial<Record<SendOutcome, string>> = {
  login: 'Sua sessão terminou. Nada foi alterado: entre de novo.',
  missing: 'O servidor ainda não permite mudar rotinas. Nada foi alterado.',
  changed: 'A rotina mudou no Hevy depois que esta tela abriu. Nada foi alterado: volte e escolha de novo.',
  losses: 'O Hevy mandou dados que esta gravação não preserva. Nada foi alterado.',
  rejected: 'O Hevy recusou a mudança. Nada foi alterado.',
  unknown: 'Não deu para confirmar se o Hevy gravou. Volte às rotinas e confira antes de tentar de novo.',
};

export default function ReplaceScreen() {
  const colors = useColors();
  const styles = useStyles();
  const local = useLocal();
  const { routineId, index, from, to } = useLocalSearchParams<{ routineId: string; index: string; from: string; to: string }>();
  const { readTraining, snapshot } = useOrbe();
  const { catalog, catalogStatus, loadCatalog } = useCatalog();
  const read = useTrainingRead(routineId ? buildReadScript(`routine?id=${encodeURIComponent(routineId)}`) : null, parseRoutineDetail);
  const [state, setState] = useState<'idle' | 'sending' | SendOutcome>('idle');
  const sending = useRef(false);
  // De volta da tela de entrar: nada foi alterado, então dá para tentar de novo.
  useFocusEffect(useCallback(() => setState((value) => (value === 'login' ? 'idle' : value)), []));

  const position = Number(index);
  const current = read.data?.routine.exercises[position];
  const before = catalog?.exercises.find(({ id }) => id === from);
  const after = catalog?.exercises.find(({ id }) => id === to);
  const failure = read.failure ? describeReadFailure(read.failure) : null;

  const send = async () => {
    if (sending.current || !read.data) return;
    sending.current = true;
    setState('sending');
    const { fingerprint, losses } = read.data;
    const content = { routineId, index: position, from, to, fingerprint, acceptLosses: losses.length > 0 };
    setState(outcomeOf(await readTraining(buildSendScript('routine/replace', content))));
    sending.current = false;
  };

  const content = () => {
    if (state === 'ok') return <Card title="Exercício substituído"><Muted>A rotina já está mudada no Hevy. Os treinos que você já fez continuam iguais.</Muted><Button label="Ver rotinas" onPress={finish} /></Card>;
    if (!read.data) return <StateCard busy={!failure} text={failure?.message ?? 'Lendo a rotina no Hevy…'} action={failure?.action ?? undefined} onPress={read.failure === 'login' ? () => router.push('/conectar') : read.retry} />;
    if (current?.templateId !== from) return <StateCard text="A rotina mudou no Hevy. Abra as rotinas de novo para escolher." action="Ver rotinas" onPress={finish} />;
    if (!after) {
      const problem = catalogStatus === 'idle' || catalogStatus === 'loading' ? null : describeReadFailure(catalogStatus);
      return <StateCard busy={!problem} text={problem?.message ?? 'Buscando o exercício escolhido…'} action={problem?.action ?? undefined} onPress={catalogStatus === 'login' ? () => router.push('/conectar') : () => loadCatalog(true)} />;
    }
    const { routine, losses } = read.data;
    const targets = groupTargets(current.sets ?? []);
    return (
      <Card title={routine.title} help="Séries, cargas, descanso e anotações continuam como estão. Ajuste a carga no Hevy se o novo exercício pedir outra. Seus treinos já feitos não mudam.">
        <View style={local.swap}>
          <View accessible style={local.side}><Text style={styles.muted}>Sai</Text><Text style={styles.body}>{current.title}</Text></View>
          <SymbolView name={{ ios: 'arrow.down', android: 'arrow_downward', web: 'arrow_downward' }} tintColor={colors.goldSoft} size={32} />
          <View accessible style={[local.side, local.enters]}><Text style={styles.muted}>Entra</Text><Text style={styles.cardTitle}>{after.title}</Text></View>
        </View>
        {before && before.type !== after.type ? <Alert>Os dois exercícios anotam coisas diferentes nas séries. Confira a rotina no Hevy depois.</Alert> : null}
        {losses.length ? <Alert>{`O Hevy não permite preservar: ${losses.join('; ')}. Esses dados serão perdidos ou arredondados na rotina inteira.`}</Alert> : null}
        <Muted>Se a rotina tiver uma anotação geral, confira-a no Hevy: ela pode não vir na leitura.</Muted>
        {targets.length ? (
          <More label="Ver as séries, que continuam iguais">
            {targets.map((group) => <Row key={group.label} label={group.label} value={group.target ?? '—'} />)}
          </More>
        ) : null}
      </Card>
    );
  };

  const settled = state !== 'idle' && state !== 'sending' && state !== 'ok';
  const ready = Boolean(snapshot && read.data && current?.templateId === from && after) && state !== 'ok';
  const footer = !ready ? undefined : settled ? (
    <>
      <Alert>{MESSAGES[state] ?? 'Não foi possível substituir.'}</Alert>
      <Button label={state === 'login' ? 'Entrar de novo' : 'Ver rotinas'} onPress={state === 'login' ? () => router.push('/conectar') : finish} />
    </>
  ) : <Button busy={state === 'sending'} label={state === 'sending' ? 'Gravando no Hevy…' : read.data?.losses.length ? 'Substituir mesmo assim' : 'Substituir no Hevy'} onPress={send} />;

  return (
    <Screen title="Substituir exercício" subtitle="Confira antes de gravar" onBack={close} footer={footer}>
      <WithSnapshot>
        {() => (
          <>
            {content()}
            {state === 'idle' ? <Button variant="quiet" label="Escolher outro" onPress={close} /> : null}
          </>
        )}
      </WithSnapshot>
    </Screen>
  );
}

const useLocal = themed((colors) => ({
  swap: { alignItems: 'center', gap: spacing.sm },
  side: { alignSelf: 'stretch', gap: spacing.xs, padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  enters: { borderWidth: 2, borderColor: colors.goldSoft },
}));
