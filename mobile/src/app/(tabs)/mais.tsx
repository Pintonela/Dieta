import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useState } from 'react';

import { Button, Card, ErrorMessage, MenuTile, More, Muted, Row, Screen, SyncStatus, WithSnapshot } from '@/components/ui';
import { useOrbe } from '@/data/orbe-provider';
import { formatDate, localDateKey } from '@/domain/orbe-state';

export default function MoreScreen() {
  const { importBackup, clear, pendingCount, retrySync } = useOrbe();
  const [confirming, setConfirming] = useState(false);
  return (
    <Screen title="Mais" subtitle="Ajuda, conta e dados">
      <WithSnapshot>
        {(snapshot) => (
          <>
            <MenuTile icon={{ ios: 'sparkles', android: 'auto_awesome', web: 'auto_awesome' }} label="Norbi" detail="Monta sua dieta e responde perguntas" onPress={() => router.push('/nutri')} />
            <Card title="Conta e nuvem" help={snapshot.source === 'cloud'
              ? 'A nuvem guarda seus dados fora do aparelho. O que você marca, muda e registra aqui vai para lá.'
              : 'O backup é uma cópia só para leitura. Para marcar e editar, entre e busque os dados da nuvem.'}>
              <Row label={snapshot.source === 'cloud' ? 'Dados buscados em' : 'Backup importado em'} detail={snapshot.source === 'cloud' ? undefined : 'Só leitura'} value={formatDate(localDateKey(new Date(snapshot.importedAt)))} />
              <Row label="Alterações não enviadas" value={pendingCount ? String(pendingCount) : 'Nenhuma'} />
              <SyncStatus />
              <Button label={snapshot.source === 'cloud' ? 'Atualizar da nuvem' : 'Entrar e buscar da nuvem'} onPress={() => router.push('/conectar')} />
            </Card>
            <ErrorMessage />
            <Card>
              <More label="Avançado: backup e remover dados">
                <Muted>Importar um backup troca os dados deste aparelho por uma cópia só para leitura.</Muted>
                <Button variant="quiet" label="Importar backup" onPress={importBackup} />
                {confirming ? (
                  <>
                    <Muted>
                      {pendingCount
                        ? `${pendingCount} ${pendingCount === 1 ? 'alteração ainda não chegou' : 'alterações ainda não chegaram'} à nuvem. Se você remover os dados agora, ${pendingCount === 1 ? 'ela será perdida' : 'elas serão perdidas'}.`
                        : 'Os dados saem deste aparelho. A nuvem não muda.'}
                    </Muted>
                    <Muted>Isto só existe aqui e será apagado de vez: treinos guardados no app, treino aberto, cuidados com o corpo e marcações da lista de compras.</Muted>
                    <Button variant="quiet" label="Cancelar" onPress={() => setConfirming(false)} />
                    {pendingCount ? <Button variant="quiet" label="Enviar alterações agora" onPress={retrySync} /> : null}
                    <Button
                      variant="danger"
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
              </More>
            </Card>
          </>
        )}
      </WithSnapshot>
      <Card title="Sobre">
        <Row label="Versão do app" value={Constants.expoConfig?.version ?? '—'} />
        <Muted>Fotos e exames continuam só no ORBE do navegador.</Muted>
      </Card>
    </Screen>
  );
}
