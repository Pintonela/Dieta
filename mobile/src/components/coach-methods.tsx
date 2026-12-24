import { useEffect, useRef, useState } from 'react';
import { Linking, Text, View } from 'react-native';

import { TextField } from '@/components/form';
import { Page, useBrain } from '@/components/nutri-brain';
import { Alert, Button, Card, ConfirmButton, LinkButton, MenuTile, More, Muted, StateCard, useStyles } from '@/components/ui';
import { COACH_IDEAS, COACHES } from '@/domain/coach-base';
import { buildMethodPrompt, MAX_MATERIAL, methodNotes, methodsOf, readCoachForm, readMethod, verdictText, type CoachForm, type CoachMethod, type MethodIdea } from '@/domain/coach-methods';
import { TOPIC_NAMES } from '@/domain/nutri-brain';

const EMPTY: CoachForm = { coach: '', link: '', material: '' };
const messageOf = (cause: unknown) => (cause instanceof Error ? cause.message : 'Não foi possível concluir.');
const open = (url: string) => { Linking.openURL(url).catch(() => {}); };

export function MethodsBrain({ onBack }: { onBack: () => void }) {
  const styles = useStyles();
  const brain = useBrain();
  const [writing, setWriting] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [made, setMade] = useState<{ form: CoachForm; ideas: MethodIdea[]; removed: number; stamp: number } | null>(null);
  const [methods, setMethods] = useState<CoachMethod[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setFailed(false);
    const gathered = await brain.gather([]).catch(() => null);
    if (gathered && !gathered.failed.includes('caderno')) setMethods(methodsOf(gathered.notes));
    else setFailed(true);
  };
  const start = useRef(load);
  useEffect(() => { start.current(); }, []);

  const attempt = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    await action().catch((cause: unknown) => setError(messageOf(cause)));
    setBusy(false);
  };
  const learn = () => attempt(async () => {
    const ready = readCoachForm(form);
    const read = readMethod(await brain.complete(buildMethodPrompt(ready)));
    if ('error' in read) throw new Error(read.error);
    setMade({ form: ready, ...read, stamp: Date.now() });
  });
  const save = () => attempt(async () => {
    if (!made) return;
    // Uma por vez: se cair no meio, salvar de novo completa sem repetir.
    for (const note of methodNotes(made.form, made.ideas, made.stamp)) await brain.note(note);
    setMade(null);
    setForm(EMPTY);
    setWriting(false);
    setMessage('Aprendido. Já vale para os próximos treinos, dietas e perguntas.');
    await load();
  });
  const remove = (id: string) => attempt(async () => {
    await brain.note({ id, remove: true });
    await load();
  });

  if (made) {
    return (
      <Page key="conferir" title="É isso que o método ensina?" subtitle={made.form.coach} onBack={() => { setError(null); setMade(null); }}
        footer={<><Alert>{error}</Alert><Button label="Sim, pode aprender" busy={busy} onPress={save} /></>}>
        {made.ideas.map((idea) => (
          <Card key={`${idea.topic}-${idea.title}`} title={idea.title}>
            <Text style={styles.small}>{TOPIC_NAMES[idea.topic]}</Text>
            <Text style={styles.body}>{idea.content}</Text>
            <Muted>{verdictText(idea)}</Muted>
            {made.ideas.length > 1 ? <LinkButton label="Tirar esta" onPress={() => setMade({ ...made, ideas: made.ideas.filter((entry) => entry !== idea) })} /> : null}
          </Card>
        ))}
        {made.removed ? <Muted>{made.removed === 1 ? 'Uma ideia ficou de fora' : `${made.removed} ideias ficaram de fora`} por falar de remédio ou hormônio, ou por estar incompleta.</Muted> : null}
        <Muted>Resumo escrito por IA, que pode errar. Tire o que não for do método.</Muted>
      </Page>
    );
  }
  if (writing) {
    return (
      <Page key="ensinar" title="Ensinar um método" onBack={() => { setError(null); setWriting(false); }}
        footer={<><Alert>{error}</Alert><Button label={busy ? 'O Norbi está estudando…' : 'Estudar este método'} busy={busy} onPress={learn} /></>}>
        <Card title="De quem é o método?">
          <TextField label="Nome do treinador" maxLength={60} value={form.coach} onChange={(coach) => setForm({ ...form, coach })} />
          <TextField label="Link do vídeo ou da página, se tiver" maxLength={95} value={form.link} onChange={(link) => setForm({ ...form, link })} />
        </Card>
        <Card title="O que o método ensina?" help="No YouTube, abra a descrição do vídeo e toque em “Mostrar transcrição” para copiar o texto. O app não assiste ao vídeo pelo link.">
          <TextField multiline maxLength={MAX_MATERIAL} label="Cole a transcrição ou conte com suas palavras" value={form.material} onChange={(material) => setForm({ ...form, material })} />
          <Muted>O texto vai para a IA da Cloudflare. Só as ideias resumidas ficam guardadas.</Muted>
        </Card>
      </Page>
    );
  }
  const coaches = [...new Set((methods ?? []).map(({ coach }) => coach))];
  return (
    <Page key="metodos" title="Métodos de treinadores" subtitle="O Norbi aprende e usa nos seus treinos" onBack={onBack}>
      <MenuTile highlight icon={{ ios: 'person.badge.plus', android: 'school', web: 'school' }} label="Ensinar um método" detail="De um vídeo, aula ou livro" onPress={() => { setMessage(null); setError(null); setWriting(true); }} />
      {message ? <Muted>{message}</Muted> : null}
      <Alert>{error}</Alert>
      {failed ? <StateCard text="Não consegui ler os métodos. Eles continuam guardados no servidor." action="Tentar de novo" onPress={load} /> : !methods ? <StateCard busy text="Abrindo os métodos…" /> : null}
      {coaches.map((coach) => (
        <Card key={coach} title={coach}>
          {methods!.filter((method) => method.coach === coach).map(({ id, title, content, topic, url }, index) => (
            <View key={id} style={index ? styles.section : undefined}>
              <More label={title}>
                <Text style={styles.small}>{TOPIC_NAMES[topic]}</Text>
                <Text style={styles.body}>{content}</Text>
                {url ? <LinkButton label="Ver a origem" onPress={() => open(url)} /> : null}
                <ConfirmButton label="Esquecer" confirm="Esquecer esta ideia" explanation="O Norbi deixa de usar esta ideia. Não dá para desfazer." onConfirm={() => { remove(id); }} />
              </More>
            </View>
          ))}
        </Card>
      ))}
      {COACHES.map((coach) => (
        <Card key={`app-${coach}`} title={coach} help="Já vem com o app. São resumos nossos de vídeos públicos.">
          {COACH_IDEAS.filter((idea) => idea.coach === coach).map(({ id, title, content, check, url }, index) => (
            <View key={id} style={index ? styles.section : undefined}>
              <More label={title}>
                <Text style={styles.body}>{content}</Text>
                <Muted>{check}</Muted>
                <LinkButton label="Ver o vídeo" onPress={() => open(url)} />
              </More>
            </View>
          ))}
        </Card>
      ))}
    </Page>
  );
}
