import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Text } from 'react-native';

import { Alert, Button, Card, formatNumber, LinkButton, Muted, Row, Screen, StateCard, useStyles, WithSnapshot } from '@/components/ui';
import { useOrbe } from '@/data/orbe-provider';
import { keepTalk } from '@/data/snapshot-storage';
import { useTrainingSince } from '@/data/training-history';
import { DAYS, formatDate, localDateKey, type OrbeSnapshot } from '@/domain/orbe-state';
import { sundayTalk } from '@/domain/sunday-talk';

const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
const shortDate = (key: string) => formatDate(key).slice(0, 5);

/** Feita por regras, no aparelho: não usa a IA nem manda nada para fora. */
export default function SundayScreen() {
  return (
    <Screen mood="oi" title="Sua semana" subtitle="Um resumo e uma ideia para a próxima" onBack={close}>
      <WithSnapshot>
        {(snapshot) => (snapshot.source === 'cloud' ? <Talk snapshot={snapshot} /> : <StateCard text="Entre na nuvem para conversar sobre a semana." action="Entrar" onPress={() => router.push('/conectar')} />)}
      </WithSnapshot>
    </Screen>
  );
}

function Talk({ snapshot }: { snapshot: OrbeSnapshot }) {
  const styles = useStyles();
  const { applyDiet, revertDay, trainingStatus, refreshTraining } = useOrbe();
  const training = useTrainingSince(28);
  const [now] = useState(() => new Date());
  const [answer, setAnswer] = useState<'sim' | 'nao' | 'desfeito' | null>(null);
  const [error, setError] = useState<string | null>(null);
  useFocusEffect(useCallback(() => {
    refreshTraining();
    keepTalk(localDateKey()).catch(() => {});
  }, [refreshTraining]));
  // Depois de responder, a proposta não pode trocar por outra na frente da pessoa.
  const fresh = useMemo(() => (answer ? null : sundayTalk(snapshot, training, now)), [answer, snapshot, training, now]);
  const [kept, setKept] = useState(fresh);
  const talk = fresh ?? kept;
  if (!talk || (!training && trainingStatus === 'loading')) return <StateCard busy text="Olhando a sua semana…" />;
  const { proposal } = talk;
  const reply = (value: 'sim' | 'nao') => { setKept(talk); setAnswer(value); };
  const accept = () => {
    if (proposal.kind !== 'dieta') return;
    try {
      applyDiet(...proposal.changes);
      reply('sim');
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível mudar a dieta agora.');
    }
  };
  const undo = () => {
    try {
      revertDay(...DAYS.map(({ id }) => id));
      setAnswer('desfeito');
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível desfazer agora.');
    }
  };
  return (
    <>
      <Card title={`De ${shortDate(talk.start)} a ${shortDate(talk.end)}`}>
        {talk.notes.map((note) => <Text key={note} style={styles.body}>{note}</Text>)}
        <LinkButton label="Ver o resumo completo" onPress={() => router.push('/resumo')} />
      </Card>
      <Card title={proposal.kind === 'manter' ? proposal.title : `Minha ideia: ${proposal.title.charAt(0).toLowerCase()}${proposal.title.slice(1)}`}>
        <Text style={styles.body}>{proposal.why}</Text>
        {proposal.kind === 'dieta' ? (
          <>
            <Row label="Média por dia" detail={`Hoje são ${formatNumber(proposal.before)} kcal`} value={`${formatNumber(proposal.after)} kcal`} />
            <Muted>Muda só as quantidades dos 7 dias. É uma sugestão por regras, e não substitui um nutricionista.</Muted>
          </>
        ) : null}
        <Alert>{error}</Alert>
        {answer === 'sim' ? <><Text accessibilityLiveRegion="polite" style={styles.body}>Pronto! A sua dieta já mudou. No próximo domingo a gente vê como foi.</Text><LinkButton label="Desfazer a mudança" onPress={undo} /></>
          : answer === 'desfeito' ? <Text accessibilityLiveRegion="polite" style={styles.body}>Desfeito. A sua dieta voltou a ser a de antes.</Text>
          : answer === 'nao' ? <Text accessibilityLiveRegion="polite" style={styles.body}>Tudo bem, nada muda. A gente conversa no próximo domingo.</Text>
          : proposal.kind === 'manter' ? <Button label="Combinado" onPress={close} />
          : (
            <>
              {proposal.kind === 'dieta' ? <Button label="Aceitar a mudança" onPress={accept} /> : <Button label={proposal.label} onPress={() => router.push(proposal.path)} />}
              <LinkButton label="Agora não" onPress={() => reply('nao')} />
            </>
          )}
        {answer ? <Button variant="quiet" label="Voltar para Hoje" onPress={() => router.replace('/')} /> : null}
      </Card>
    </>
  );
}
