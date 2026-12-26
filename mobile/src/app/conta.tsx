import { router } from 'expo-router';
import { useState } from 'react';

import { LookChoice } from '@/components/look-choice';
import { SignOutCard } from '@/components/sign-out';
import { Button, Card, ErrorMessage, LinkButton, More, Muted, Row, Screen, SyncStatus, WithSnapshot } from '@/components/ui';
import { useOrbe } from '@/data/orbe-provider';
import { healthSupported } from '@/data/health';
import { remindersNeedHome, remindersSupported } from '@/data/reminders';
import { useSaved } from '@/data/use-saved';
import { formatDate, localDateKey } from '@/domain/orbe-state';

const close = () => (router.canGoBack() ? router.back() : router.replace('/mais'));

/** Conta, backup e remoção dos dados. Fica fora da aba Mais, a um toque dela. */
export default function AccountScreen() {
  const { importBackup, clear, pendingCount, retrySync } = useOrbe();
  const { waiting } = useSaved();
  const [confirming, setConfirming] = useState(false);
  return (
    <Screen title="Conta e dados" onBack={close}>
      <WithSnapshot>
        {(snapshot) => (
          <>
            <Card title="Conta e nuvem" help={snapshot.source === 'cloud'
              ? 'A nuvem guarda seus dados fora do aparelho. O que você marca, muda e registra aqui vai para lá.'
              : 'O backup é uma cópia só para leitura. Para marcar e editar, entre e busque os dados da nuvem.'}>
              <Row label={snapshot.source === 'cloud' ? 'Dados buscados em' : 'Backup importado em'} detail={snapshot.source === 'cloud' ? undefined : 'Só leitura'} value={formatDate(localDateKey(new Date(snapshot.importedAt)))} />
              <Row label="Alterações não enviadas" value={pendingCount ? String(pendingCount) : 'Nenhuma'} />
              <SyncStatus />
              <Button label={snapshot.source === 'cloud' ? 'Atualizar da nuvem' : 'Entrar e buscar da nuvem'} onPress={() => router.push('/conectar')} />
            </Card>
            {healthSupported ? <Card title="Relógio"><Muted>Energia, sono e passos, de qualquer relógio que grave no Health Connect.</Muted><Button variant="quiet" label="Abrir relógio" onPress={() => router.push('/relogio')} /></Card> : null}
            {remindersSupported || remindersNeedHome ? <Card title="Lembretes"><Muted>Avisos de refeição, água, treino, diário e da conversa de domingo.</Muted><Button variant="quiet" label="Abrir lembretes" onPress={() => router.push('/lembretes')} /></Card> : null}
            <Card title="Privacidade"><Muted>Veja como os seus dados são usados, baixe uma cópia ou apague a conta.</Muted><Button variant="quiet" label="Abrir privacidade" onPress={() => router.push('/privacidade')} /></Card>
            {snapshot.source === 'cloud' ? <Card title="Versões anteriores"><Muted>Mudou algo sem querer? Volte a dieta, as avaliações e o diário a outro dia.</Muted><Button variant="quiet" label="Ver versões" onPress={() => router.push('/versoes')} /></Card> : null}
            <Card title="Aparência"><LookChoice /></Card>
            {snapshot.hevy ? <Card title="Hevy"><Muted>O Norbi não usa mais o Hevy. Traga uma última vez o que é seu.</Muted><Button variant="quiet" label="Trazer do Hevy" onPress={() => router.push('/trazer-hevy')} /></Card> : null}
            <SignOutCard />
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
                    <Muted>Isto só existe aqui e será apagado de vez: {waiting ? 'rotinas ainda não enviadas, ' : ''}treino aberto, cuidados com o corpo, lembretes e marcações da lista de compras.</Muted>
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
            {/* Discreto de propósito. Só quem tem exames no site antigo, por enquanto o dono, tem o que ver. */}
            {snapshot.hevy ? <LinkButton label="Exames de sangue" onPress={() => router.push('/exames')} /> : null}
          </>
        )}
      </WithSnapshot>
    </Screen>
  );
}
