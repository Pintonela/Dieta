import { File, FileMode } from 'expo-file-system';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';

import { TextField } from '@/components/form';
import { Alert, Button, Card, formatNumber, LinkButton, Muted, Row, Screen, StateCard, WithSnapshot } from '@/components/ui';
import {
  buildSendScripts, describeLibraryFailure, describeReaderFailure, findImported, nameFromUri, parseReaderMessage, prepareDocument, problemOfFile,
  READ_LIBRARY_SCRIPT, READ_SCRIPT, READER_HTML, SEND_TIMEOUT_MS, SLICE_BYTES, sliceScript, toBase64, type LibraryDocument,
} from '@/data/cloud-library';
import { useOrbe } from '@/data/orbe-provider';

/** Sem notícia do leitor por este tempo, a leitura é interrompida. */
const SILENCE_MS = 90_000;

type Page = { page: number; text: string };
type Picked = { file: File; size: number };
type Ready = { document: LibraryDocument; chunks: string[]; pages: number };
type Step = { name: 'choose' | 'reading' | 'review' | 'sending' | 'done' | 'exists'; label?: string };

const close = () => (router.canGoBack() ? router.back() : router.replace('/nutri'));
const messageOf = (cause: unknown) => (cause instanceof Error ? cause.message : 'Não foi possível concluir.');
const megabytes = (size: number) => `${formatNumber(Math.max(size / 1024 / 1024, 0.1), 1)} MB`;

async function readSlice(file: File, offset: number) {
  const handle = file.open(FileMode.ReadOnly);
  try {
    handle.offset = offset;
    return await handle.readBytes(SLICE_BYTES);
  } finally {
    handle.close();
  }
}

/** Arquivos que ainda estão em outro serviço, como o Google Drive, não abrem aos pedaços: aí vem tudo de uma vez. */
async function openPdf(file: File, size: number) {
  try {
    const first = await readSlice(file, 0);
    if (first.length === size) return async (offset: number) => first.subarray(offset);
    // Só vale ler aos pedaços se dá mesmo para saltar dentro do arquivo.
    if (first.length && (await readSlice(file, size - 1)).length === 1) return (offset: number) => readSlice(file, offset);
  } catch {
    // Segue para a leitura inteira.
  }
  const all = await file.bytes();
  return async (offset: number) => all.subarray(offset, offset + SLICE_BYTES);
}

/** Página invisível e sem acesso à sessão, que só transforma o PDF em texto. */
function PdfReader({ picked, onProgress, onFinish }: { picked: Picked; onProgress: (page: number, total: number) => void; onFinish: (pages: Page[] | null, code: string) => void }) {
  const webView = useRef<WebView<object>>(null);
  const work = useRef({ offset: 0, pages: [] as Page[], finished: false, read: null as null | ((offset: number) => Promise<Uint8Array>) });
  const [heard, setHeard] = useState(0);

  const finish = (pages: Page[] | null, code = '') => {
    if (work.current.finished) return;
    work.current.finished = true;
    onFinish(pages, code);
  };
  const latestFinish = useRef(finish);
  useEffect(() => {
    latestFinish.current = finish;
  });
  useEffect(() => {
    const timer = setTimeout(() => latestFinish.current(null, 'timeout'), SILENCE_MS);
    return () => clearTimeout(timer);
  }, [heard]);

  const sendNext = async () => {
    const { offset } = work.current;
    if (offset >= picked.size) return webView.current?.injectJavaScript(READ_SCRIPT);
    try {
      work.current.read ??= await openPdf(picked.file, picked.size);
      const bytes = await work.current.read(offset);
      if (!bytes.length) return finish(null, 'file');
      work.current.offset = offset + bytes.length;
      webView.current?.injectJavaScript(sliceScript(toBase64(bytes)));
    } catch {
      finish(null, 'file');
    }
  };

  const receive = (data: string) => {
    if (work.current.finished) return;
    const message = parseReaderMessage(data);
    setHeard((count) => count + 1);
    if (message.type === 'error') return finish(null, message.code);
    if (message.type === 'done') return finish(work.current.pages);
    if (message.type !== 'page') return void sendNext();
    work.current.pages.push({ page: message.page, text: message.text });
    if (message.page === 1 || message.page % 25 === 0) onProgress(message.page, message.total);
  };

  return (
    <View style={hidden.reader} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {/* Não usar `incognito`: no Android ele apaga os cookies do app inteiro e derrubaria o login. */}
      <WebView<object>
        ref={webView}
        source={{ html: READER_HTML }}
        // Tudo passa pela função abaixo; fora desta lista, o endereço abriria no navegador do aparelho.
        originWhitelist={['*']}
        onShouldStartLoadWithRequest={({ url }) => url.startsWith('about:')}
        setSupportMultipleWindows={false}
        thirdPartyCookiesEnabled={false}
        domStorageEnabled={false}
        onMessage={({ nativeEvent }) => receive(nativeEvent.data)}
        onError={() => finish(null, 'reader')}
        onRenderProcessGone={() => finish(null, 'memory')}
      />
    </View>
  );
}

export default function ImportPdfScreen() {
  const { snapshot, readTraining } = useOrbe();
  const [step, setStep] = useState<Step>({ name: 'choose' });
  const [picked, setPicked] = useState<Picked | null>(null);
  const [name, setName] = useState('');
  const [twin, setTwin] = useState<{ name: string; same: boolean } | null>(null);
  const [ready, setReady] = useState<Ready | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Vale na hora: dois toques seguidos não podem abrir dois seletores nem enviar duas vezes.
  const busy = useRef(false);

  const choose = async () => {
    if (busy.current) return;
    busy.current = true;
    setError(null);
    try {
      const answer = await File.pickFileAsync({ mimeTypes: 'application/pdf' });
      if (answer.canceled) return;
      const file = answer.result;
      const problem = problemOfFile(file.size);
      if (problem) return setError(problem);
      setReady(null);
      setName(nameFromUri(file.uri));
      setPicked({ file, size: file.size });
      setStep({ name: 'reading', label: 'Abrindo o PDF…' });
    } catch {
      setError(describeReaderFailure('file'));
    } finally {
      busy.current = false;
    }
  };

  const finishReading = (pages: Page[] | null, code: string) => {
    setPicked(null);
    try {
      if (!pages || !picked) throw new Error(describeReaderFailure(code));
      setReady({ ...prepareDocument('', picked.size, pages), pages: pages.length });
      setStep({ name: 'review' });
    } catch (cause) {
      setError(messageOf(cause));
      setStep({ name: 'choose' });
    }
  };

  const send = async (anyway = false) => {
    if (busy.current || !ready) return;
    if (!name.trim()) return setError('Escreva o nome do livro ou artigo.');
    const document = { ...ready.document, name: name.trim() };
    busy.current = true;
    setError(null);
    setStep({ name: 'sending', label: 'Conferindo a biblioteca…' });
    let started = false;
    const request = async (script: string) => {
      const result = await readTraining(script, SEND_TIMEOUT_MS);
      if (result.type !== 'loaded') throw new Error(describeLibraryFailure(result));
      return result.body;
    };
    try {
      const found = findImported(await request(READ_LIBRARY_SCRIPT), document);
      if (found && (found.same || !anyway)) {
        setTwin(found);
        return setStep({ name: 'exists' });
      }
      const scripts = buildSendScripts(document, ready.chunks);
      for (const [index, script] of scripts.entries()) {
        setStep({ name: 'sending', label: `Enviando o texto: parte ${index + 1} de ${scripts.length}` });
        started = true;
        await request(script);
      }
      setStep({ name: 'done' });
    } catch (cause) {
      setError(`${messageOf(cause)}${started ? ' O envio não terminou, e o PDF só entra na biblioteca quando estiver completo. Enviar de novo recomeça sem duplicar.' : ' Nada foi enviado.'}`);
      setStep({ name: 'review' });
    } finally {
      busy.current = false;
    }
  };

  const usable = snapshot?.source === 'cloud' && Platform.OS !== 'web';
  const content = () => {
    if (snapshot?.source !== 'cloud') return <StateCard text="Entre na nuvem para importar PDFs." action="Entrar" onPress={() => router.push('/conectar')} />;
    if (!usable) return <StateCard text="A importação de PDF funciona só no celular. No computador, use a Biblioteca no site do ORBE." />;
    if (step.name === 'reading' || step.name === 'sending') {
      return (
        <>
          <StateCard busy text={step.label ?? 'Aguarde…'} />
          <Muted>Deixe o app aberto até terminar.</Muted>
        </>
      );
    }
    if (step.name === 'done' || step.name === 'exists') {
      return (
        <Card title={step.name === 'done' ? 'PDF importado' : twin?.same ? 'Este PDF já está na biblioteca' : 'Parece que este PDF já está na biblioteca'}>
          <Muted>{step.name === 'done' ? `“${name.trim()}” já pode ser usado pelo Norbi nas respostas.` : `Ele aparece como “${twin?.name}”${twin?.same ? '' : ', que tem exatamente o mesmo tamanho'}. Nada foi enviado, para não repetir o documento.`}</Muted>
        </Card>
      );
    }
    if (step.name === 'review' && ready) {
      return (
        <Card title="Confira antes de enviar">
          <TextField label="Nome do livro ou artigo" maxLength={240} value={name} onChange={(value) => { setName(value); setError(null); }} />
          <Row label="Páginas" value={formatNumber(ready.pages)} />
          <Row label="Tamanho" value={megabytes(ready.document.size)} />
          <Muted>O texto deste PDF vai para a sua nuvem. O arquivo original continua só no aparelho. Quando você fizer perguntas, trechos podem ser enviados à IA da Cloudflare.</Muted>
        </Card>
      );
    }
    return (
      <Card title="Escolha um livro ou artigo" help="Até 25 MB e 1.000 páginas, com texto que dê para selecionar. Páginas escaneadas como imagem não funcionam. O texto é tirado aqui no aparelho.">
        <Muted>O Norbi usa o texto dele nas respostas. Você confere antes de enviar.</Muted>
      </Card>
    );
  };
  const actions = () => {
    if (step.name === 'reading' || step.name === 'sending') return null;
    if (step.name === 'done' || step.name === 'exists') {
      return (
        <>
          <Button label="Voltar" onPress={close} />
          {step.name === 'exists' && !twin?.same ? <Button variant="quiet" label="É outro documento: enviar" onPress={() => send(true)} /> : null}
          <LinkButton label="Importar outro PDF" onPress={() => { setReady(null); setStep({ name: 'choose' }); }} />
        </>
      );
    }
    const reviewing = step.name === 'review' && ready;
    return (
      <>
        <Alert>{error}</Alert>
        {reviewing ? <Button label="Enviar o texto" onPress={() => send()} /> : <Button label="Escolher PDF" onPress={choose} />}
        {reviewing ? <LinkButton label="Escolher outro PDF" onPress={choose} /> : null}
      </>
    );
  };

  return (
    <Screen title="Importar PDF" subtitle="Biblioteca do Norbi" onBack={close} footer={usable ? actions() : undefined}>
      <WithSnapshot>{content}</WithSnapshot>
      {picked ? <PdfReader picked={picked} onProgress={(page, total) => setStep({ name: 'reading', label: `Lendo a página ${page} de ${total}` })} onFinish={finishReading} /> : null}
    </Screen>
  );
}

const hidden = StyleSheet.create({
  reader: { position: 'absolute', width: 1, height: 1, opacity: 0 },
});
