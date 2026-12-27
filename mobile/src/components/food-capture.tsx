import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRef, useState } from 'react';
import { Linking, Text, View } from 'react-native';

import { TextField } from '@/components/form';
import { Alert, Button, Card, formatNumber, LinkButton, More, Muted, Row, StateCard, useStyles } from '@/components/ui';
import { AI_TIMEOUT_MS, buildPlateScript, describeNutriFailure } from '@/data/cloud-brain';
import { useOrbe } from '@/data/orbe-provider';
import { pickPhotos } from '@/data/pick-photos';
import { BARCODE_CREDIT, productUrl, readCode, readProduct } from '@/domain/barcode';
import { foodFrom, foodNames, readGrams, type DiaryFood, type FoodChoice } from '@/domain/diary';
import type { OrbeSnapshot } from '@/domain/orbe-state';
import { nudge, parsePlate, plateMissing, type PlateItem } from '@/domain/plate';
import { radius } from '@/theme';

const messageOf = (cause: unknown) => (cause instanceof Error ? cause.message : 'Não foi possível concluir.');
const gramsOf = (typed: string) => {
  try {
    return readGrams(typed);
  } catch {
    return null;
  }
};

/** Foto → palpite da IA → a pessoa confere → soma ao dia. */
export function PlatePhoto({ snapshot, onAdd, onBack }: { snapshot: OrbeSnapshot; onAdd: (foods: DiaryFood[]) => void; onBack: () => void }) {
  const styles = useStyles();
  const { readTraining } = useOrbe();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<(PlateItem & { typed: string })[] | null>(null);

  const [lost, setLost] = useState<string[]>([]);

  const look = async (source: 'camera' | 'library') => {
    setError(null);
    try {
      const [image] = await pickPhotos(source, 1, 'plate');
      if (!image) return;
      setBusy(true);
      const result = await readTraining(buildPlateScript(image, foodNames(snapshot)), AI_TIMEOUT_MS);
      if (result.type !== 'loaded') throw new Error(describeNutriFailure(result));
      const text = String(JSON.parse(result.body).text);
      setLost(plateMissing(text, snapshot));
      setItems(parsePlate(text, snapshot).map((item) => ({ ...item, typed: item.unread ? '' : String(item.grams) })));
    } catch (cause) {
      setError(messageOf(cause));
    }
    setBusy(false);
  };
  if (busy) return <StateCard busy text="Olhando o seu prato…" />;
  if (!items) {
    return (
      <Card title="Foto do prato">
        <Muted>Tire de cima, com boa luz e o prato inteiro. Deixe um garfo ao lado: ele mostra o tamanho. O Norbi diz o que parece ser e você confere.</Muted>
        <Alert>{error}</Alert>
        <Button label="Tirar foto" onPress={() => look('camera')} />
        <Button variant="quiet" label="Escolher uma foto" onPress={() => look('library')} />
        <Muted>A foto vai para a IA da Cloudflare só para esta conta e o Norbi não a guarda.</Muted>
        <LinkButton label="Voltar" onPress={onBack} />
      </Card>
    );
  }
  const known = items.map(({ food, typed }) => ({ food, grams: gramsOf(typed) }));
  const total = known.reduce((sum, { food, grams }) => sum + (grams ? foodFrom(food, grams).kcal ?? 0 : 0), 0);
  const save = () => {
    if (known.some(({ grams }) => grams === null)) return setError('Confira as gramas: escreva só números.');
    onAdd(known.map(({ food, grams }) => foodFrom(food, grams!)));
  };
  return (
    <Card title="É isto que você comeu?">
      <Muted>É um palpite. A foto não mostra óleo, molho nem o peso certo: corrija o que souber.</Muted>
      {items.map(({ food, grams, typed, guessed, measure, unread }, index) => (
        <View key={index} style={styles.section}>
          {unread && !typed ? <Muted>Vi este alimento, mas não a quantidade. Escreva quanto foi.</Muted> : null}
          {measure && (unread || typed === String(grams)) ? <Muted>{`Parece: ${measure}`}</Muted> : null}
          <TextField decimal label={`${food.name} (gramas)`} maxLength={6} value={typed} onChange={(value) => { setItems(items.map((item, position) => (position === index ? { ...item, typed: value } : item))); setError(null); }} />
          <View style={styles.row}>
            {[false, true].map((up) => <View key={String(up)} style={styles.rowLabel}><Button variant="quiet" label={up ? 'Era mais' : 'Era menos'} spoken={`${food.name}: era ${up ? 'mais' : 'menos'}`} disabled={!known[index].grams} onPress={() => { setItems(items.map((item, position) => (position === index ? { ...item, typed: String(nudge(known[index].grams!, up)) } : item))); setError(null); }} /></View>)}
          </View>
          <Row label={guessed ? 'Calorias (palpite da IA)' : 'Calorias (tabela)'} value={known[index].grams ? `${formatNumber(foodFrom(food, known[index].grams!).kcal ?? 0)} kcal` : '—'} />
          <LinkButton label={`Tirar ${food.name}`} onPress={() => setItems(items.filter((_, position) => position !== index))} />
        </View>
      ))}
      {lost.length ? <Muted>{`Vi também, mas não sei as calorias: ${lost.join(', ')}. Some à mão, se quiser.`}</Muted> : null}
      <Row strong label="Total estimado" value={`${formatNumber(total)} kcal`} />
      <Alert>{error}</Alert>
      {items.length ? <Button label="Somar ao dia" onPress={save} /> : null}
      <LinkButton label="Outra foto" onPress={() => { setItems(null); setError(null); }} />
      <LinkButton label="Escrever à mão" onPress={onBack} />
    </Card>
  );
}

const WAIT_MS = 12_000;
async function findProduct(code: string): Promise<FoodChoice> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), WAIT_MS);
  const response = await fetch(productUrl(code), { signal: stop.signal }).catch(() => null);
  clearTimeout(timer);
  if (!response || (!response.ok && response.status !== 404)) throw new Error('Não foi possível consultar agora. Confira a internet e tente de novo.');
  const food = readProduct(await response.json().catch(() => null));
  if (!food) throw new Error('Este produto ainda não está na base. Volte e escreva à mão, com as calorias do rótulo.');
  return food;
}

/** Pela câmera ou digitando os números. O produto achado segue para a escolha da quantidade. */
export function BarcodeReader({ onFound, onBack }: { onFound: (food: FoodChoice) => void; onBack: () => void }) {
  const styles = useStyles();
  const [permission, ask] = useCameraPermissions();
  const [camera, setCamera] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A câmera avisa o mesmo código várias vezes por segundo.
  const reading = useRef(false);
  const find = async (raw: string) => {
    const code = readCode(raw);
    if (!code) return setError('Confira os números embaixo das barras: são 8, 12 ou 13.');
    if (reading.current) return;
    reading.current = true;
    setCamera(false);
    setTyped(code);
    setBusy(true);
    setError(null);
    try {
      onFound(await findProduct(code));
    } catch (cause) {
      setError(messageOf(cause));
    }
    reading.current = false;
    setBusy(false);
  };
  const openCamera = async () => {
    setError(null);
    const allowed = permission?.granted || (await ask().catch(() => null))?.granted;
    if (allowed) setCamera(true);
    else setError('Sem a câmera, digite os números embaixo das barras.');
  };
  if (busy) return <StateCard busy text="Procurando o produto…" />;
  return (
    <Card title="Código de barras">
      {camera ? (
        <>
          <View style={{ borderRadius: radius.md, height: 260, overflow: 'hidden' }}>
            <CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e'] }}
              onBarcodeScanned={({ data }) => { if (readCode(data)) find(data); }}
              onMountError={() => { setCamera(false); setError('A câmera não abriu. Digite os números embaixo das barras.'); }} />
          </View>
          <Muted>Aponte para as barras, bem de perto e sem tremer.</Muted>
        </>
      ) : <Button label="Ler com a câmera" onPress={openCamera} />}
      <TextField decimal label="Ou digite os números" maxLength={18} value={typed} onChange={(value) => { setTyped(value); setError(null); }} />
      <Alert>{error}</Alert>
      <Button variant="quiet" label="Procurar" onPress={() => find(typed)} />
      <More label="De onde vêm os dados">
        <Text style={styles.small}>{BARCODE_CREDIT.text}. Pode haver erro: compare com o rótulo.</Text>
        <LinkButton label="Abrir o site" onPress={() => { Linking.openURL(BARCODE_CREDIT.url).catch(() => {}); }} />
      </More>
      <LinkButton label="Voltar" onPress={onBack} />
    </Card>
  );
}
