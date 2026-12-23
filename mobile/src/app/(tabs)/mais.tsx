import { router } from 'expo-router';
import { useState } from 'react';

import { Button, Card, ErrorMessage, Muted, Screen, WithSnapshot } from '@/components/ui';
import { useOrbe } from '@/data/orbe-provider';
import { formatDate, localDateKey } from '@/domain/orbe-state';

export default function MoreScreen() {
  const { importBackup, clear, pendingCount, retrySync } = useOrbe();
  const [confirming, setConfirming] = useState(false);
  return (
    <Screen title="Mais" subtitle="Dados deste aparelho">
      <WithSnapshot>
        {(snapshot) => (
          <Card title={snapshot.source === 'cloud' ? 'Dados da nuvem' : 'Backup importado'}>
            <Muted>
              {snapshot.source === 'cloud' ? 'Buscados' : 'Importados'} em {formatDate(localDateKey(new Date(snapshot.importedAt)))}.{' '}
              {snapshot.source === 'cloud'
                ? 'As marcações e quantidades que você muda em Hoje vão para a nuvem; o resto ainda é só leitura.'
                : 'Um backup é só leitura: busque da nuvem para marcar e editar.'}{' '}
              Fotos e exames não são copiados.
            </Muted>
            <Button label="Atualizar da nuvem" onPress={() => router.push('/conectar')} />
            <Button variant="quiet" label="Importar backup" onPress={importBackup} />
            {confirming ? (
              <>
                <Muted>
                  {pendingCount
                    ? `${pendingCount} ${pendingCount === 1 ? 'alteração ainda não chegou' : 'alterações ainda não chegaram'} à nuvem. Se você remover os dados agora, ${pendingCount === 1 ? 'ela será perdida' : 'elas serão perdidas'}.`
                    : 'Os dados saem deste aparelho. A nuvem não muda.'}
                </Muted>
                <Button label="Cancelar" onPress={() => setConfirming(false)} />
                {pendingCount ? <Button variant="quiet" label="Enviar alterações agora" onPress={retrySync} /> : null}
                <Button
                  variant="quiet"
                  label={pendingCount ? 'Perder as alterações e remover' : 'Remover dados'}
                  onPress={() => {
                    setConfirming(false);
                    void clear(pendingCount > 0);
                  }}
                />
              </>
            ) : (
              <Button variant="quiet" label="Remover dados deste aparelho" onPress={() => setConfirming(true)} />
            )}
            <ErrorMessage />
          </Card>
        )}
      </WithSnapshot>
    </Screen>
  );
}
