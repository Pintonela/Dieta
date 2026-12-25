import { Card, More, Muted, Row } from '@/components/ui';
import { useHealth } from '@/data/use-health';
import { effectText, habitEffects } from '@/domain/day-note';
import type { Diary } from '@/domain/diary';

/** Diário e sono lado a lado. A conta é feita no aparelho; sem relógio ligado, não aparece, ou diz o que falta com `explain`. */
export function HabitSleep({ diary, age, explain }: { diary: Diary | undefined; age: number | null; explain?: boolean }) {
  const { status, days } = useHealth();
  if (explain && (status === 'off' || status === 'ask' || status === 'install')) return <Muted>A comparação com o sono aparece no app Android, com o relógio ligado. O que você anotar agora já fica guardado.</Muted>;
  if (status !== 'ready' || !days) return null;
  return (
    <Card title="Seus hábitos e o seu sono">
      {habitEffects(diary, days, age).map((effect) => (
        <Row key={effect.field} label={effect.label} detail={effectText(effect)} value={effect.scores ? `${effect.scores[0]} × ${effect.scores[1]}` : '—'} />
      ))}
      <More label="Como ler">
        <Muted>É a nota média do sono nas noites com e sem cada hábito, nos últimos 30 dias. Mostra o que aconteceu junto, e não prova a causa.</Muted>
      </More>
    </Card>
  );
}
