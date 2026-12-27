import { router } from 'expo-router';
import { useState } from 'react';

import { Button, Card, ErrorMessage, Muted } from '@/components/ui';
import { useOpenWorkout } from '@/data/live-provider';
import { useOrbe } from '@/data/orbe-provider';
import { useSaved } from '@/data/use-saved';

/** Sair da conta: espera o que falta enviar e avisa o que só existe neste aparelho. */
export function SignOutCard({ title = 'Sair', label = 'Sair da conta' }: { title?: string; label?: string }) {
  const { leave, pendingCount, retrySync } = useOrbe();
  const { live } = useOpenWorkout();
  const { waiting, sync } = useSaved();
  const [exit, setExit] = useState<'ask' | 'busy' | null>(null);
  const unsent = pendingCount + waiting;
  const go = async () => {
    setExit('busy');
    const left = await leave();
    setExit(null);
    if (left) router.replace('/');
  };
  return (
    <Card title={title}>
      {unsent ? (
        <>
          <Muted>{`${unsent} ${unsent === 1 ? 'mudança ainda não chegou' : 'mudanças ainda não chegaram'} à sua conta. Envie antes de sair, para não perder.`}</Muted>
          <Button variant="quiet" label="Enviar agora" onPress={() => { if (pendingCount) retrySync(); if (waiting) void sync(); }} />
        </>
      ) : exit ? (
        <>
          {live ? <Muted>{`O treino “${live.title}” está aberto e será perdido. Conclua antes, se quiser guardar.`}</Muted> : null}
          <Muted>Também saem deste aparelho os cuidados com o corpo, os lembretes e as marcações da lista de compras.</Muted>
          {live ? <Button label="Voltar ao treino" onPress={() => router.push('/treino')} /> : null}
          <Button variant="danger" busy={exit === 'busy'} label={live ? 'Sair e perder o treino' : label} onPress={() => void go()} />
          <ErrorMessage />
          <Button variant="quiet" label="Cancelar" onPress={() => setExit(null)} />
        </>
      ) : (
        <>
          <Muted>Dieta, avaliações, treinos feitos e rotinas continuam na sua conta.</Muted>
          <Button variant="quiet" label={label} onPress={() => setExit('ask')} />
        </>
      )}
    </Card>
  );
}
