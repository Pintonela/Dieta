import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ComponentProps } from 'react';
import { BackHandler, Linking, Platform, Text, View } from 'react-native';

import { Choice, TextField } from '@/components/form';
import { Alert, Button, Card, ConfirmButton, LinkButton, MenuTile, More, Muted, Screen, StateCard, useStyles } from '@/components/ui';
import { AI_TIMEOUT_MS, buildAiScript, buildGatherScript, buildNoteScript, describeNutriFailure } from '@/data/cloud-brain';
import { useOrbe } from '@/data/orbe-provider';
import { plainNotes } from '@/domain/coach-methods';
import { goalsOf, type Topic } from '@/domain/goals';
import { BASE } from '@/domain/nutri-base';
import { parseGathered, pubmedUrl, sourcesFor, TOPIC_NAMES, topicsForQuestion, type Gathered, type Note, type Source } from '@/domain/nutri-brain';
import { answerQuestion } from '@/domain/ask';
import { plainAnswer } from '@/domain/plain-answers';
import { NOT_WAIT, urgentAnswer } from '@/domain/urgent';
import { parseLibrary } from '@/domain/nutri-library';
import { formatDate, localDateKey, type Measurement } from '@/domain/orbe-state';

const messageOf = (cause: unknown) => (cause instanceof Error ? cause.message : 'Não foi possível concluir.');
const open = (url: string) => { Linking.openURL(url).catch(() => {}); };

/** Parte de uma tela com etapas: o voltar do aparelho faz o mesmo que a seta, em vez de fechar tudo. Sem `onBack`, não há para onde voltar. */
export function Page({ onBack, ...props }: ComponentProps<typeof Screen> & { onBack?: () => void }) {
  useFocusEffect(useCallback(() => {
    if (Platform.OS === 'web') return;
    const listener = BackHandler.addEventListener('hardwareBackPress', () => { onBack?.(); return true; });
    return () => listener.remove();
  }, [onBack]));
  return <Screen {...props} onBack={onBack} />;
}

/** Pedidos ao cérebro do Norbi. Lançam um erro já explicado. */
/** Pedidos que restam à IA hoje, como o servidor informou na última resposta. O dia dele vira em UTC. */
let aiLeft: { day: string; left: number } | null = null;
const listeners = new Set<() => void>();
const utcDay = () => new Date().toISOString().slice(0, 10);
function keepAiLeft(left: number) {
  aiLeft = { day: utcDay(), left };
  listeners.forEach((listener) => listener());
}
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const readAiLeft = () => (aiLeft?.day === utcDay() ? aiLeft.left : null);
/** `null` enquanto o servidor não disse nada hoje. */
export const useAiLeft = () => useSyncExternalStore(subscribe, readAiLeft, readAiLeft);

export function useBrain() {
  const { readTraining } = useOrbe();
  const read = async (script: string, timeout?: number) => {
    const result = await readTraining(script, timeout);
    if (result.type !== 'loaded') throw new Error(describeNutriFailure(result));
    return result.body;
  };
  return {
    gather: async (topics: Topic[], question = '') => parseGathered(await read(buildGatherScript(topics, question), AI_TIMEOUT_MS)),
    complete: async (prompt: string) => {
      const result = await readTraining(buildAiScript(prompt), AI_TIMEOUT_MS);
      if (result.type !== 'loaded') {
        if (result.type === 'failed' && result.status === 429) keepAiLeft(0);
        throw new Error(describeNutriFailure(result));
      }
      const { text, left } = JSON.parse(result.body) as { text?: unknown; left?: unknown };
      if (typeof left === 'number') keepAiLeft(left);
      return String(text ?? '');
    },
    note: (change: Note | { id: string; remove: true }) => read(buildNoteScript(change)),
  };
}

const KINDS: Record<Source['kind'], string> = { caderno: 'Do seu caderno', base: 'Base inicial', estudo: 'Estudo do PubMed', pdf: 'Do seu PDF', treinador: 'Prática de treinador' };

export function SourceList({ sources, label = 'Fonte' }: { sources: Source[]; label?: string }) {
  const styles = useStyles();
  return (
    <>
      {sources.map(({ kind, name, content, url, level }, index) => (
        <View key={`${kind}-${index}`} style={index ? styles.section : undefined}>
          <Text style={styles.small}>{label} {index + 1} · {KINDS[kind]}{level ? ` · evidência ${level}` : ''}</Text>
          <Text style={styles.body}>{name}</Text>
          {kind === 'estudo' ? null : <Muted>{content}</Muted>}
          {url ? <LinkButton label={kind === 'treinador' ? 'Ver a origem' : 'Abrir no PubMed'} onPress={() => open(url)} /> : null}
        </View>
      ))}
    </>
  );
}

export function AskBrain({ assessment, onBack }: { assessment: Measurement | null; onBack: () => void }) {
  const styles = useStyles();
  const brain = useBrain();
  const [question, setQuestion] = useState('');
  const [step, setStep] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [answer, setAnswer] = useState<{ question: string; text: string | null; note: string | null; sources: Source[]; fixed?: boolean } | null>(null);

  const ask = async () => {
    const asked = question.trim();
    if (step) return;
    if (asked.length < 3) return setError('Escreva pelo menos três letras.');
    setError(null);
    setAnswer(null);
    const urgent = urgentAnswer(asked) ?? plainAnswer(asked);
    if (urgent) return setAnswer({ question: asked, text: urgent, note: null, sources: [], fixed: true });
    setStep('Procurando no caderno, nos estudos e nos PDFs…');
    try {
      const topics = topicsForQuestion(asked, goalsOf(assessment?.focus));
      const gathered = await brain.gather(topics, asked);
      const sources = sourcesFor(asked, topics, gathered);
      const missing = gathered.failed.length ? `Não consegui ler: ${gathered.failed.join(', ')}.` : null;
      setStep('Escrevendo a resposta…');
      try {
        const { text, kind, invented } = await answerQuestion(brain.complete, asked, sources);
        if (kind === 'fixed') return setAnswer({ question: asked, text, note: null, sources: [], fixed: true });
        const general = kind === 'general';
        setAnswer({ question: asked, text, note: [missing, invented ? 'Retirei citações de fontes que não existem. Confira a resposta com cuidado.' : null].filter(Boolean).join(' ') || null, sources: general ? [] : sources });
      } catch (cause) {
        setAnswer({ question: asked, text: null, note: `${messageOf(cause)}${sources.length ? ' Veja abaixo o que as fontes dizem.' : ''} ${NOT_WAIT}`, sources });
      }
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setStep(null);
    }
  };

  return (
    <Page title="Perguntar" onBack={onBack} footer={<><Alert>{error}</Alert><Button label="Perguntar" busy={Boolean(step)} onPress={ask} /></>}>
      <Card title="O que você quer saber?" help="A resposta usa o seu caderno, os seus PDFs e estudos do PubMed. Sem estudo sobre o tema, dou uma suposição da IA e aviso. O PubMed não recebe nada seu.">
        <TextField multiline label="Exemplo: quanta proteína por dia para ganhar músculos?" value={question} onChange={setQuestion} />
        <Muted>A pergunta e os trechos das fontes vão para a IA da Cloudflare, onde seus dados já ficam.</Muted>
      </Card>
      {step ? <StateCard busy text={step} /> : null}
      {answer ? (
        <Card title={answer.text ? answer.question : 'Sem resposta da IA'}>
          {answer.text ? <Text style={styles.body}>{answer.text}</Text> : null}
          {answer.note ? <Muted>{answer.note}</Muted> : null}
          {answer.text && !answer.fixed ? <Muted>Texto escrito por IA, que pode errar. Não substitui um profissional.</Muted> : null}
        </Card>
      ) : null}
      {answer?.sources.length ? <Card title="Fontes"><SourceList sources={answer.sources} /></Card> : null}
    </Page>
  );
}

const topicOptions = Object.entries(TOPIC_NAMES).map(([value, label]) => ({ value, label }));

export function StudiesBrain({ assessment, onBack }: { assessment: Measurement | null; onBack: () => void }) {
  const styles = useStyles();
  const brain = useBrain();
  const [topic, setTopic] = useState<string>(() => topicsForQuestion('', goalsOf(assessment?.focus))[0] ?? 'proteina');
  const [found, setFound] = useState<Partial<Record<string, Gathered['evidence'][number]>>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const evidence = found[topic];

  const search = async () => {
    if (loading) return;
    setLoading(true);
    setError(null);
    try {
      const [entry] = (await brain.gather([topic as Topic])).evidence;
      if (!entry) throw new Error('O PubMed não respondeu agora. Tente de novo em alguns minutos.');
      setFound((current) => ({ ...current, [entry.topic]: entry }));
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setLoading(false);
    }
  };

  const base = BASE.filter((entry) => entry.topic === topic);
  return (
    <Page title="Estudos" onBack={onBack}>
      <Card>
        <Choice required label="Escolha um tema" options={topicOptions} value={topic} onChange={(value) => { setTopic(value); setError(null); }} />
      </Card>
      <Card title="O que já sabemos" help="O Norbi já nasce com estas conclusões. Cada uma foi conferida no resumo do estudo.">
        {base.length ? base.map((entry, index) => (
          <View key={entry.id} style={index ? styles.section : undefined}>
            <Text style={styles.cardTitle}>{entry.title}</Text>
            <Text style={styles.body}>{entry.content}</Text>
            <Text style={styles.small}>{entry.source}</Text>
            <LinkButton label="Abrir no PubMed" onPress={() => open(pubmedUrl(entry.pmid))} />
          </View>
        )) : <Muted>Ainda não há conclusões prontas para este tema. Busque os estudos abaixo.</Muted>}
      </Card>
      <Card title="Melhores estudos do PubMed" help="PubMed é uma biblioteca pública de estudos de saúde. Na escolha contam o tipo de estudo, a idade dele, a população e as limitações que os autores apontam. Os títulos estão em inglês, como no PubMed. Use “Perguntar” para ter a explicação em português.">
        {evidence ? (
          <>
            <Muted>
              {evidence.studies.length ? `Ficaram ${evidence.studies.length} de ${evidence.studies.length + evidence.discarded} estudos lidos` : 'Nenhum estudo passou no filtro'}{evidence.fetchedAt ? `, em ${formatDate(localDateKey(new Date(evidence.fetchedAt)))}` : ''}.
            </Muted>
            {evidence.studies.map((study) => (
              <View key={study.id} style={styles.section}>
                <View>
                  <Text style={styles.small}>Evidência {study.level}{study.researcher ? ` · ${study.researcher}, pesquisador de referência` : ''}</Text>
                  <Text style={styles.body}>{study.title}</Text>
                  <Text style={styles.small}>{[study.author, study.journal, study.year, ...study.cautions].filter(Boolean).join(' · ')}</Text>
                </View>
                <LinkButton label="Abrir no PubMed" onPress={() => open(pubmedUrl(study.id))} />
              </View>
            ))}
          </>
        ) : <Button label={loading ? 'Lendo e filtrando o PubMed…' : 'Buscar os melhores estudos'} busy={loading} onPress={search} />}
        <Alert>{error}</Alert>
      </Card>
    </Page>
  );
}

const EMPTY = { title: '', source: '', content: '' };

/** O id nasce com o texto: se a resposta se perder, salvar de novo não repete a anotação. */
export type Lesson = { id: string; editing: boolean; form: typeof EMPTY; before: typeof EMPTY };
export const newLesson = (): Lesson => ({ id: `nota-${Date.now()}`, editing: false, form: EMPTY, before: EMPTY });

export function TeachBrain({ lesson, onChange, onBack }: { lesson: Lesson; onChange: (lesson: Lesson) => void; onBack: () => void }) {
  const styles = useStyles();
  const brain = useBrain();
  const { id, editing, form, before } = lesson;
  const unsaved = form.title !== before.title || form.source !== before.source || form.content !== before.content;
  const [writing, setWriting] = useState(false);
  const [blocked, setBlocked] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [data, setData] = useState<Gathered | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const set = (values: Partial<typeof EMPTY>) => { onChange({ ...lesson, form: { ...form, ...values } }); setError(null); setMessage(null); setBlocked(null); };
  const clear = () => { onChange(newLesson()); setBlocked(null); };
  const write = () => { setWriting(true); setBlocked(null); setMessage(null); setError(null); };
  const edit = (note: Note) => {
    if (unsaved && note.id !== id) return setBlocked(note.id);
    const opened = { title: note.title, source: note.source, content: note.content };
    if (note.id !== id) onChange({ id: note.id, editing: true, form: opened, before: opened });
    write();
  };

  const load = async () => {
    setFailed(false);
    try {
      const gathered = await brain.gather([]);
      setData(gathered);
      if (gathered.failed.includes('caderno')) setFailed(true);
    } catch (cause) {
      setFailed(true);
      setError(messageOf(cause));
    }
  };
  // A leitura começa uma única vez, ao abrir o caderno.
  const start = useRef(load);
  useEffect(() => { start.current(); }, []);

  const change = async (note: Note | { id: string; remove: true }, done: string) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await brain.note(note);
      setMessage(done);
      // Apagar outra anotação não mexe no texto que está sendo escrito.
      if (note.id === id) { clear(); setWriting(false); }
      await load();
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setBusy(false);
    }
  };
  const save = () => {
    const [title, source, content] = [form.title.trim(), form.source.trim(), form.content.trim()];
    if (!title || !source || !content) return setError('Preencha o tema, a origem e o que ele deve aprender.');
    change({ id, title, source, content }, 'Aprendido. Vale a partir da próxima pergunta.');
  };
  const documents = data?.library ? parseLibrary(data.library).documents : [];

  if (writing) {
    return (
      <Page key="escrever" title={editing ? 'Corrigir anotação' : 'Ensinar algo novo'}
        // O texto não salvo fica guardado e pode ser retomado no caderno.
        onBack={() => { if (!unsaved && !busy) clear(); setWriting(false); }}
        footer={
          <>
            <Alert>{error}</Alert>
            <Button label="Salvar no caderno" busy={busy} onPress={save} />
            {!busy && (editing || unsaved) ? <LinkButton label={editing ? 'Cancelar correção' : 'Limpar'} onPress={() => { clear(); setError(null); if (editing) setWriting(false); }} /> : null}
          </>
        }>
        <Card title="Sua anotação" help="O que você ensina vem antes das outras fontes e aparece com a origem. Resuma com as suas palavras em vez de copiar textos inteiros.">
          <TextField label="Tema" maxLength={120} value={form.title} onChange={(title) => set({ title })} />
          <TextField label="De onde veio? Livro, aula, nutricionista" maxLength={160} value={form.source} onChange={(source) => set({ source })} />
          <TextField multiline maxLength={4000} label="O que ele deve saber, com as suas palavras" value={form.content} onChange={(content) => set({ content })} />
        </Card>
      </Page>
    );
  }
  return (
    <Page key="caderno" title="Meu caderno" subtitle="O que você ensina ao Norbi" onBack={onBack}>
      <MenuTile highlight icon={{ ios: 'square.and.pencil', android: 'edit_note', web: 'edit_note' }} label={unsaved ? 'Continuar o texto não salvo' : 'Ensinar algo novo'} detail={unsaved ? form.title || undefined : 'Escreva com as suas palavras'} onPress={write} />
      {message ? <Muted>{message}</Muted> : null}
      <Alert>{error}</Alert>
      {failed ? <StateCard text="Não consegui ler o caderno. Suas anotações continuam guardadas no servidor." action="Tentar de novo" onPress={load} />
        : !data ? <StateCard busy text="Abrindo o caderno…" />
        : plainNotes(data.notes).length ? plainNotes(data.notes).map((note) => (
          <Card key={note.id} title={note.title}>
            <Text style={styles.body}>{note.content}</Text>
            <Muted>Origem: {note.source}</Muted>
            <Alert>{blocked === note.id ? 'Há um texto não salvo. Salve ou limpe antes de abrir esta anotação.' : null}</Alert>
            <More label="Corrigir ou apagar">
              <Button variant="quiet" label="Corrigir" disabled={busy} onPress={() => edit(note)} />
              <ConfirmButton label="Apagar" confirm="Apagar anotação" explanation={`“${note.title}” sai do caderno. Não dá para desfazer.`} onConfirm={() => { change({ id: note.id, remove: true }, 'Anotação apagada.'); }} />
            </More>
          </Card>
        )) : <StateCard text="Ainda vazio. O que você salvar aparece aqui." />}
      {data ? (
        <>
          <Card title={`PDFs na biblioteca: ${documents.length}`} help={Platform.OS === 'web' ? undefined : 'Inclua livros e artigos em PDF por aqui, uma vez cada, para não repetir.'}>
            {documents.length ? <More label="Ver a lista">{documents.map((document) => <Muted key={document.id}>{document.name}</Muted>)}</More> : <Muted>Livros e artigos em PDF também viram fonte das respostas.</Muted>}
          </Card>
          {Platform.OS === 'web' ? <Muted>Para incluir um PDF, use o Norbi instalado no Android.</Muted> : <MenuTile icon={{ ios: 'doc.badge.plus', android: 'upload_file', web: 'upload_file' }} label="Importar PDF" onPress={() => router.push('/importar-pdf')} />}
        </>
      ) : null}
    </Page>
  );
}
