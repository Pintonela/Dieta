import Constants from 'expo-constants';
import { router } from 'expo-router';
import { Text } from 'react-native';

import { Alert, Button, Card, LinkButton, Muted, Row, Screen, useStyles } from '@/components/ui';
import { builtAt } from '@/data/app-update';
import { useUpdate } from '@/data/use-update';
import { version } from '@/data/version';
import { NEWS } from '@/domain/news';
import { formatDate, localDateKey } from '@/domain/orbe-state';

const close = () => (router.canGoBack() ? router.back() : router.replace('/mais'));
const REFRESH = { ios: 'arrow.clockwise', android: 'refresh', web: 'refresh' } as const;

const TEXTS = {
  ready: { title: 'Tem uma versão nova!', text: 'Leva poucos segundos. O que você marcou continua guardado.' },
  latest: { title: 'Tudo em dia', text: 'Você já está na versão mais nova.' },
  install: { title: 'Esta precisa ser instalada', text: 'A novidade mexe em peças do celular. O arquivo chega pelo e-mail do Norbi. Toque abaixo para ver como.' },
};

export default function UpdateScreen() {
  const styles = useStyles();
  const { state, checked, busy, error, again, apply } = useUpdate();
  const built = builtAt();
  const { title, text } = state ? TEXTS[state] : checked
    ? { title: 'Não consegui conferir', text: 'Confira a internet e tente de novo.' }
    : { title: 'Procurando novidades…', text: 'Só um instante.' };
  return (
    <Screen title="Atualização" subtitle="A versão do seu Norbi" mood={state === 'ready' ? 'festa' : undefined} onBack={close}>
      <Card>
        <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.cardTitle}>{title}</Text>
        <Muted>{text}</Muted>
        <Alert>{error}</Alert>
        {state === 'ready' ? <Button icon={REFRESH} busy={busy} label="Atualizar agora" onPress={() => void apply()} /> : null}
        {state === 'install' ? <Button label="Ver como instalar" onPress={() => router.push('/instalar')} /> : null}
        {state !== 'ready' && checked ? <Button variant="quiet" icon={REFRESH} busy={busy} label="Procurar de novo" onPress={() => void again()} /> : null}
        <Row label="Versão do app" detail={built ? `Feita em ${formatDate(localDateKey(built))}, às ${built.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : undefined} value={Constants.expoConfig?.version ?? '—'} />
      </Card>
      <Card title="Novidades">
        {NEWS.slice(0, 3).map(({ date, items }) => (
          <Text key={date} style={styles.body}>
            <Text style={styles.value}>{formatDate(date)}</Text>{items.map((item) => `\n• ${item}`)}
          </Text>
        ))}
      </Card>
      <Muted>{version === 'android'
        ? 'O Norbi também procura sozinho ao abrir e usa a versão nova na próxima vez. Não precisa de link nem mexer no bloqueador.'
        : 'No navegador, a versão nova chega quando você abre o Norbi.'}</Muted>
      <LinkButton label="Voltar" onPress={close} />
    </Screen>
  );
}
