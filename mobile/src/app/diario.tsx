import { router } from 'expo-router';
import { useState } from 'react';

import { Choice } from '@/components/form';
import { HabitSleep } from '@/components/habit-sleep';
import { Alert, Button, Card, Muted, Screen, StateCard, SyncStatus, WithSnapshot } from '@/components/ui';
import { useOrbe } from '@/data/orbe-provider';
import { NOTE_FIELDS } from '@/domain/day-note';
import { localDateKey } from '@/domain/orbe-state';

const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function DiaryScreen() {
  const { answerNote } = useOrbe();
  const [when, setWhen] = useState('hoje');
  const [error, setError] = useState<string | null>(null);
  const now = new Date();
  const date = localDateKey(when === 'hoje' ? now : new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  return (
    <Screen title="Diário do dia" subtitle="Três toques, para entender o seu sono" onBack={close}>
      <WithSnapshot>
        {(snapshot) => {
          if (snapshot.source !== 'cloud') return <StateCard text="Para anotar o seu dia, busque os dados da nuvem em Mais." action="Voltar" onPress={close} />;
          const note = snapshot.diary?.[date]?.note;
          return (
            <>
              <Card>
                <Choice required paired label="Quando?" options={[{ value: 'hoje', label: 'Hoje' }, { value: 'ontem', label: 'Ontem' }]} value={when} onChange={setWhen} />
                {NOTE_FIELDS.map(({ id, label, options }) => (
                  <Choice key={id} label={label} options={[...options]} value={note?.[id] ?? ''} onChange={(value) => {
                    try {
                      answerNote(date, id, value || null);
                      setError(null);
                    } catch (cause) {
                      setError(cause instanceof Error ? cause.message : 'Não foi possível anotar.');
                    }
                  }} />
                ))}
                <Alert>{error}</Alert>
                <Muted>Tocou errado? Toque de novo para apagar. O que ficar vazio não entra na conta.</Muted>
              </Card>
              <HabitSleep explain diary={snapshot.diary} age={snapshot.measurements[0]?.body?.age ?? null} />
              <SyncStatus />
              <Button label="Pronto" onPress={close} />
            </>
          );
        }}
      </WithSnapshot>
    </Screen>
  );
}
