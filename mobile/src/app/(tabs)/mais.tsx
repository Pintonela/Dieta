import { router } from 'expo-router';
import { useState } from 'react';

import { Button, Card, ErrorMessage, Muted, Screen, WithSnapshot } from '@/components/ui';
import { useOrbe } from '@/data/orbe-provider';
import { formatDate, localDateKey } from '@/domain/orbe-state';

export default function MoreScreen() {
  const { importBackup, clear, pendingCount } = useOrbe();
  const [confirming, setConfirming] = useState(false);
  return (
    <Screen title="Mais" subtitle="Dados deste aparelho">
      <WithSnapshot>
        {(snapshot) => (
          <Card title={snapshot.source === 'cloud' ? 'Dados da nuvem' : 'Backup importado'}>
            <Muted>
              {snapshot.source === 'cloud' ? 'Buscados' : 'Importados'} em {formatDate(localDateKey(new Date(snapshot.importedAt)))}.{' '}
              {snapshot.source === 'cloud'
                ? 'O que você marca em Hoje é enviado à nuvem; o resto ainda é só leitura.'
                : 'Um backup é só leitura: busque da nuvem para marcar o que comeu.'}{' '}
              Fotos e exames não são copiados.
            </Muted>
            <Button label="Atualizar da nuvem" onPress={() => router.push('/conectar')} />
            <Button variant="quiet" label="Importar backup" onPress={importBackup} />
            <Button
              variant="quiet"
              label={confirming ? (pendingCount ? 'Há marcações não enviadas. Remover mesmo assim' : 'Toque de novo para remover') : 'Remover dados deste aparelho'}
              onPress={() => {
                if (confirming) void clear();
                setConfirming(!confirming);
              }}
            />
            <ErrorMessage />
          </Card>
        )}
      </WithSnapshot>
    </Screen>
  );
}
