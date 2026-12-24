import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Text, View } from 'react-native';

import { Choice, TextField } from '@/components/form';
import { Alert, Button, Card, ConfirmButton, Muted, Row, styles } from '@/components/ui';
import { AI_TIMEOUT_MS, buildAiScript, buildGatherScript, buildNoteScript, describeNutriFailure } from '@/data/cloud-brain';
import { useOrbe } from '@/data/orbe-provider';
import { goalsOf, type Topic } from '@/domain/goals';
import { BASE } from '@/domain/nutri-base';
import { checkCitations, parseGathered, pubmedUrl, sourcesFor, TOPIC_NAMES, topicsForQuestion, type Gathered, type Note, type Source } from '@/domain/nutri-brain';
import { buildGroundedPrompt } from '@/domain/nutri-core.mjs';
import { parseLibrary } from '@/domain/nutri-library';
import { formatDate, localDateKey, type Measurement } from '@/domain/orbe-state';
import { colors } from '@/theme';

const messageOf = (cause: unknown) => (cause instanceof Error ? cause.message : 'Não foi possível concluir.');
const open = (url: string) => { Linking.openURL(url).catch(() => {}); };
const Loading = ({ label }: { label: string }) => <><ActivityIndicator accessibilityLabel={label} color={colors.gold} /><Muted>{label}</Muted></>;

/** Pedidos ao cérebro do ORBE Nutri. Lançam um erro já explicado. */
export function useBrain() {
  const { readTraining } = useOrbe();
  const read = async (script: string, timeout?: number) => {
    const result = await readTraining(script, timeout);
    if (result.type !== 'loaded') throw new Error(describeNutriFailure(result));
    return result.body;
  };
  return {
    gather: async (topics: Topic[], question = '') => parseGathered(await read(buildGatherScript(topics, question), AI_TIMEOUT_MS)),
    complete: async (prompt: string) => String((JSON.parse(await read(buildAiScript(prompt), AI_TIMEOUT_MS)) as { text?: unknown }).text ?? ''),
    note: (change: Note | { id: string; remove: true }) => read(buildNoteScript(change)),
  };
}

const KINDS: Record<Source['kind'], string> = { caderno: 'Do seu caderno', base: 'Base inicial', estudo: 'Estudo do PubMed', pdf: 'Do seu PDF' };

export function SourceList({ sources, label = 'Fonte' }: { sources: Source[]; label?: string }) {
  return (
    <>
      {sources.map(({ kind, name, content, url, level }, index) => (
        <View key={`${kind}-${name}`} style={index ? styles.section : undefined}>
          <Text style={styles.small}>{label} {index + 1} · {KINDS[kind]}{level ? ` · evidência ${level}` : ''}</Text>
          <Text style={styles.body}>{name}</Text>
          {kind === 'estudo' ? null : <Muted>{content}</Muted>}
          {url ? <Button variant="quiet" label="Abrir no PubMed" onPress={() => open(url)} /> : null}
        </View>
      ))}
    </>
  );
}

export function AskBrain({ assessment }: { assessment: Measurement | null }) {
  const brain = useBrain();
  const [question, setQuestion] = useState('');
  const [step, setStep] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [answer, setAnswer] = useState<{ question: string; text: string | null; note: string | null; sources: Source[] } | null>(null);

  const ask = async () => {
    const asked = question.trim();
    if (step) return;
    if (asked.length < 3) return setError('Escreva pelo menos três letras.');
    setError(null);
    setAnswer(null);
    setStep('Procurando no caderno, nos estudos e nos PDFs…');
    try {
      const topics = topicsForQuestion(asked, goalsOf(assessment?.focus));
      const gathered = await brain.gather(topics, asked);
      const sources = sourcesFor(asked, topics, gathered);
      const missing = gathered.failed.length ? `Não consegui ler: ${gathered.failed.join(', ')}.` : null;
      if (!sources.length) return setAnswer({ question: asked, text: null, note: [missing, 'Não encontrei fonte que trate disso, por isso não vou responder de cabeça. Tente outras palavras ou ensine o tema em “Ensinar”.'].filter(Boolean).join(' '), sources });
      setStep('Escrevendo a resposta com as fontes…');
      try {
        const { text, invented } = checkCitations(await brain.complete(buildGroundedPrompt(asked, sources)), sources);
        setAnswer({ question: asked, text, note: [missing, invented ? 'Retirei citações de fontes que não existem. Confira a resposta com cuidado.' : null].filter(Boolean).join(' ') || null, sources });
      } catch (cause) {
        setAnswer({ question: asked, text: null, note: `${messageOf(cause)} Veja abaixo o que as fontes dizem.`, sources });
      }
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setStep(null);
    }
  };

  return (
    <>
      <Card title="O que você quer saber?">
        <TextField multiline label="Uma pergunta, como: quanta proteína por dia para hipertrofia?" value={question} onChange={setQuestion} />
        <Button label="Perguntar" onPress={ask} />
        {step ? <Loading label={step} /> : null}
        <Alert>{error}</Alert>
        <Muted>A pergunta e os trechos vão para a IA da Cloudflare, onde seus dados do ORBE já ficam. O PubMed não recebe nada seu.</Muted>
      </Card>
      {answer ? (
        <Card title={answer.text ? answer.question : 'Sem resposta da IA'}>
          {answer.text ? <Text style={styles.body}>{answer.text}</Text> : null}
          {answer.note ? <Muted>{answer.note}</Muted> : null}
          {answer.text ? <Muted>Texto escrito por IA, que pode errar. Não substitui um profissional.</Muted> : null}
        </Card>
      ) : null}
      {answer?.sources.length ? <Card title="Fontes"><SourceList sources={answer.sources} /></Card> : null}
    </>
  );
}

const topicOptions = Object.entries(TOPIC_NAMES).map(([value, label]) => ({ value, label }));

export function StudiesBrain({ assessment }: { assessment: Measurement | null }) {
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

  return (
    <>
      <Card title="Tema">
        <Choice required label="Escolha um tema" options={topicOptions} value={topic} onChange={(value) => { setTopic(value); setError(null); }} />
      </Card>
      <Card title="Base inicial">
        <Muted>{BASE.some((entry) => entry.topic === topic) ? 'O ORBE Nutri já nasce com estas conclusões. Cada uma foi conferida no resumo do estudo.' : 'Ainda não há conclusões prontas para este tema. Busque os estudos abaixo.'}</Muted>
        {BASE.filter((entry) => entry.topic === topic).map((entry) => (
          <View key={entry.id} style={styles.section}>
            <Text style={styles.cardTitle}>{entry.title}</Text>
            <Text style={styles.body}>{entry.content}</Text>
            <Row label={entry.source} value="" hint="Abre o estudo no PubMed" onPress={() => open(pubmedUrl(entry.pmid))} />
          </View>
        ))}
      </Card>
      <Card title="Melhores estudos do PubMed">
        {evidence ? (
          <>
            <Muted>
              {evidence.studies.length ? `Ficaram ${evidence.studies.length} de ${evidence.studies.length + evidence.discarded} estudos lidos` : 'Nenhum estudo passou no filtro'}{evidence.fetchedAt ? `, em ${formatDate(localDateKey(new Date(evidence.fetchedAt)))}` : ''}. Contam o tipo de estudo, a idade dele, a população e as limitações que os autores apontam.
            </Muted>
            {evidence.studies.map((study) => (
              <View key={study.id} style={styles.section}>
                <Text style={styles.small}>Evidência {study.level}{study.researcher ? ` · ${study.researcher}, pesquisador de referência` : ''}</Text>
                <Row label={study.title} detail={[study.author, study.journal, study.year, ...study.cautions].filter(Boolean).join(' · ')} value="" hint="Abre o estudo no PubMed" onPress={() => open(pubmedUrl(study.id))} />
              </View>
            ))}
            <Muted>Os títulos estão em inglês, como no PubMed. Pergunte em “Perguntar” para ter a explicação em português.</Muted>
          </>
        ) : <Button label={loading ? 'Buscando…' : 'Buscar os melhores estudos'} onPress={search} />}
        {loading ? <Loading label="Lendo e filtrando o PubMed…" /> : null}
        <Alert>{error}</Alert>
      </Card>
    </>
  );
}

const EMPTY = { title: '', source: '', content: '' };

/** O id nasce com o texto: se a resposta se perder, salvar de novo não repete a anotação. */
export type Lesson = { id: string; editing: boolean; form: typeof EMPTY; before: typeof EMPTY };
export const newLesson = (): Lesson => ({ id: `nota-${Date.now()}`, editing: false, form: EMPTY, before: EMPTY });

export function TeachBrain({ lesson, onChange }: { lesson: Lesson; onChange: (lesson: Lesson) => void }) {
  const brain = useBrain();
  const { id, editing, form, before } = lesson;
  const unsaved = form.title !== before.title || form.source !== before.source || form.content !== before.content;
  const [blocked, setBlocked] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [data, setData] = useState<Gathered | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const set = (values: Partial<typeof EMPTY>) => { onChange({ ...lesson, form: { ...form, ...values } }); setError(null); setMessage(null); setBlocked(null); };
  const clear = () => { onChange(newLesson()); setBlocked(null); };
  const edit = (note: Note) => {
    if (unsaved && note.id !== id) return setBlocked(note.id);
    const opened = { title: note.title, source: note.source, content: note.content };
    if (note.id !== id) onChange({ id: note.id, editing: true, form: opened, before: opened });
    setMessage(null);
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
  // A leitura começa uma única vez, ao abrir a aba.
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
      if (note.id === id) clear();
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

  return (
    <>
      <Card title={editing ? 'Corrigir anotação' : 'Ensinar algo novo'}>
        <TextField label="Tema" maxLength={120} value={form.title} onChange={(title) => set({ title })} />
        <TextField label="De onde veio? Livro, aula, nutricionista" maxLength={160} value={form.source} onChange={(source) => set({ source })} />
        <TextField multiline maxLength={4000} label="O que ele deve saber, com as suas palavras" value={form.content} onChange={(content) => set({ content })} />
        <Alert>{error}</Alert>
        {message ? <Muted>{message}</Muted> : null}
        <Button label={busy ? 'Salvando…' : 'Salvar no caderno'} onPress={save} />
        {editing || unsaved ? <Button variant="quiet" label={editing ? 'Cancelar correção' : 'Limpar'} onPress={clear} /> : null}
        <Muted>O que você ensina vem antes das outras fontes e aparece com a origem. Resuma com as suas palavras em vez de copiar textos inteiros.</Muted>
      </Card>
      <Card title="Seu caderno">
        {failed ? <><Muted>Não consegui ler o caderno. Suas anotações continuam guardadas no servidor.</Muted><Button variant="quiet" label="Tentar de novo" onPress={load} /></>
          : data ? data.notes.length ? data.notes.map((note) => (
          <View key={note.id} style={styles.section}>
            <Row label={note.title} detail={note.source} value="" hint="Abre para corrigir" onPress={() => edit(note)} />
            <Alert>{blocked === note.id ? 'Há um texto não salvo acima. Salve ou limpe antes de abrir esta anotação.' : null}</Alert>
            <Muted>{note.content}</Muted>
            <ConfirmButton label="Apagar" confirm="Apagar anotação" explanation={`“${note.title}” sai do caderno. Não dá para desfazer.`} onConfirm={() => { change({ id: note.id, remove: true }, 'Anotação apagada.'); }} />
          </View>
        )) : <Muted>Ainda vazio. O que você salvar aparece aqui.</Muted> : <Loading label="Abrindo o caderno…" />}
      </Card>
      {data ? (
        <Card title={`PDFs na biblioteca: ${documents.length}`}>
          {documents.map((document) => <Muted key={document.id}>{document.name}</Muted>)}
          <Muted>Inclua livros e artigos em PDF por aqui ou pela Biblioteca no site do ORBE. Evite mandar o mesmo arquivo pelos dois, para não repetir.</Muted>
          <Button variant="quiet" label="Importar PDF" onPress={() => router.push('/importar-pdf')} />
        </Card>
      ) : null}
    </>
  );
}
