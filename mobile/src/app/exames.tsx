import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';

import { Card, More, Muted, Row, Screen, StateCard } from '@/components/ui';
import { run } from '@/data/cloud-photos';
import { useOrbe } from '@/data/orbe-provider';
import { parseExams, type Exam } from '@/domain/exams';
import { formatDate, localDateKey } from '@/domain/orbe-state';

const close = () => (router.canGoBack() ? router.back() : router.replace('/conta'));
const READ_EXAMS_SCRIPT = run('/api/state');
type View = Exam[] | 'loading' | 'login' | 'failed';

/** Só para quem procura. Os exames são lidos na hora e somem ao fechar a tela: nada fica no aparelho. */
export default function ExamsScreen() {
  const { snapshot, loading, readTraining } = useOrbe();
  const read = useRef(readTraining);
  const [view, setView] = useState<View>('loading');
  const [round, setRound] = useState(0);
  const cloud = snapshot?.source === 'cloud';
  useEffect(() => {
    if (!cloud) return;
    let active = true;
    read.current(READ_EXAMS_SCRIPT)
      .then((answer) => { if (active) setView(answer.type === 'loaded' ? parseExams(answer.body) : answer.type); })
      .catch(() => { if (active) setView('failed'); });
    return () => { active = false; };
  }, [cloud, round]);
  const enter = () => router.push('/conectar');
  return (
    <Screen title="Exames de sangue" subtitle="Só você vê" onBack={close}>
      {loading ? <StateCard busy text="Abrindo…" />
        : !cloud ? <StateCard text="Entre na sua conta para ver os exames." action="Entrar" onPress={enter} />
          : view === 'loading' ? <StateCard busy text="Buscando seus exames…" />
            : view === 'login' ? <StateCard text="Sua sessão terminou." action="Entrar de novo" onPress={enter} />
              : view === 'failed' ? <StateCard text="Não foi possível buscar os exames." action="Tentar de novo" onPress={() => { setView('loading'); setRound((value) => value + 1); }} />
                : !view.length ? <StateCard text="Nenhum exame guardado. Por enquanto, eles entram só pelo site antigo, em Nutrição e exames." /> : (
                  <>
                    <Card><Muted>Os números foram lidos do arquivo por um programa e podem ter erro: confira no laudo. O Norbi não interpreta exames. Quem faz isso é o seu médico ou nutricionista.</Muted></Card>
                    {view.map((exam) => <ExamCard key={exam.id} exam={exam} />)}
                  </>
                )}
    </Screen>
  );
}

function ExamCard({ exam }: { exam: Exam }) {
  return (
    <Card title={exam.name}>
      {exam.savedOn ? <Muted>Guardado em {formatDate(localDateKey(exam.savedOn))}</Muted> : null}
      {exam.total ? null : <Muted>Não achei resultados neste arquivo. Veja o texto dele no site antigo.</Muted>}
      {exam.groups.map(({ category, results }) => (
        <More key={category} label={`${category} (${results.length})`}>
          {results.map((result, index) => (
            <Row key={index} label={result.label} detail={result.details || undefined} value={result.value ? `${result.value} ${result.unit}`.trim() : 'Ver laudo'} />
          ))}
        </More>
      ))}
    </Card>
  );
}
