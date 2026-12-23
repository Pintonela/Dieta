import { Card, formatNumber, Muted, Row, Screen, WithSnapshot } from '@/components/ui';
import { formatDate } from '@/domain/orbe-state';

const show = (value: number | null, unit: string) => (value === null ? '—' : `${formatNumber(value, 1)} ${unit}`);

export default function ProgressScreen() {
  return (
    <Screen title="Evolução" subtitle="Avaliações e medidas">
      <WithSnapshot>
        {({ measurements }) => {
          if (!measurements.length) return <Card><Muted>Nenhuma avaliação registrada neste backup.</Muted></Card>;
          const [latest, ...previous] = measurements;
          return (
            <>
              <Card title={`Última avaliação · ${formatDate(latest.date)}`}>
                <Row label="Peso" value={show(latest.weight, 'kg')} />
                <Row label="Gordura corporal" value={show(latest.bodyFat, '%')} />
                <Row label="Cintura" value={show(latest.waist, 'cm')} />
              </Card>
              {previous.length ? (
                <Card title="Histórico">
                  {previous.map((entry, index) => (
                    <Row
                      key={`${entry.id}-${index}`}
                      label={formatDate(entry.date)}
                      detail={`Gordura ${show(entry.bodyFat, '%')} · Cintura ${show(entry.waist, 'cm')}`}
                      value={show(entry.weight, 'kg')}
                    />
                  ))}
                </Card>
              ) : null}
            </>
          );
        }}
      </WithSnapshot>
    </Screen>
  );
}
