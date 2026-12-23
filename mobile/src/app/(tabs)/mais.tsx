import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useState } from 'react';

import { Button, Card, ErrorMessage, Muted, Row, Screen, SyncStatus, WithSnapshot } from '@/components/ui';
import { useOrbe } from '@/data/orbe-provider';
import { formatDate, localDateKey } from '@/domain/orbe-state';

export default function MoreScreen() {
  const { importBackup, clear, pendingCount, retrySync } = useOrbe();
  const [confirming, setConfirming] = useState(false);
  return (
    <Screen title="Mais" subtitle="Seus dados e o app">
      <WithSnapshot>
        {(snapshot) => (
          <>
          <Card title={snapshot.source === 'cloud' ? 'Dados da nuvem' : 'Backup importado'}>
            <Row label={snapshot.source === 'cloud' ? 'Buscados em' : 'Importados em'} value={formatDate(localDateKey(new Date(snapshot.importedAt)))} />
            <Row label="Alterações para enviar" value={String(pendingCount)} />
            <SyncStatus />
            <Muted>
              {snapshot.source === 'cloud'
                ? 'As marcações e quantidades que você muda em Hoje vão para a nuvem; o resto ainda é só leitura.'
                : 'Um backup é só leitura: busque da nuvem para marcar e editar.'}{' '}
              Fotos e exames não são copiados.
            </Muted>
            <Button label={snapshot.source === 'cloud' ? 'Atualizar da nuvem' : 'Entrar e buscar da nuvem'} onPress={() => router.push('/conectar')} />
            <Button variant="quiet" label="Importar backup" onPress={importBackup} />
            <ErrorMessage />
          </Card>
          <Card title="Este aparelho">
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
          </Card>
          </>
        )}
      </WithSnapshot>
      <Card title="Sobre">
        <Row label="Versão do app" value={Constants.expoConfig?.version ?? '—'} />
        <Muted>Fotos, exames, IA e montagem da dieta continuam no ORBE do navegador.</Muted>
      </Card>
    </Screen>
  );
}
