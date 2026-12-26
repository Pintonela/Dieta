import { useState } from 'react';
import { Text } from 'react-native';

import { MultiChoice, TextField } from '@/components/form';
import { useBrain } from '@/components/nutri-brain';
import { Alert, Button, Card, ConfirmButton, Muted, useStyles } from '@/components/ui';
import { useCare } from '@/data/use-care';
import { areaOf, AREAS, blockText, buildCarePrompt, CARE_WARNING, readCare, SIGNS, STOP_SIGNS, understand, type Area, type Care, type Sign } from '@/domain/body-care';
import { formatDate } from '@/domain/orbe-state';

/** Estado do passo "algo incomoda?". Desligado, nada do que foi guardado antes muda o treino. Sem resposta nova, vale o que já estava guardado. */
export function useCareStep(on: boolean) {
  const { saved: kept, change } = useCare();
  const saved = on ? kept : null;
  const [picked, setPicked] = useState<Area[] | null>(null);
  const [signs, setSigns] = useState<Sign[]>([]);
  // Texto escrito e ainda não interpretado: nunca pode passar despercebido.
  const [text, setText] = useState('');
  const [unread, setUnread] = useState(false);
  const areas = picked ?? saved?.areas ?? [];
  const care: Care = { areas, paused: areas.filter((area) => saved?.worse[area]) };
  return {
    saved, areas, signs, care, text, setAreas: setPicked, setSigns,
    write: (value: string) => { setText(value); setUnread(Boolean(value.trim())); },
    /** Soma o que foi entendido ao que está marcado agora, mesmo que a pessoa tenha mexido durante a espera. */
    add: (heard: { areas: Area[]; signs: Sign[] }) => {
      setPicked((now) => AREAS.map(({ value }) => value).filter((value) => (now ?? saved?.areas ?? []).includes(value) || heard.areas.includes(value)));
      setSigns((now) => SIGNS.map(({ value }) => value).filter((value) => now.includes(value) || heard.signs.includes(value)));
      setUnread(false);
    },
    /** Lança o aviso quando há um sinal em que o app não deve sugerir exercício. */
    check: () => {
      const blocked = blockText(signs);
      if (blocked) throw new Error(blocked);
      if (unread) throw new Error('Toque em “Entender o que escrevi” antes de continuar, ou apague o texto.');
    },
    remember: () => { change((before) => ({ ...before, areas })).catch(() => {}); },
    allow: (area: Area) => { change((before) => ({ ...before, worse: { ...before.worse, [area]: undefined } })).catch(() => {}); },
  };
}

/** Sempre à vista onde o app recomenda algo para o corpo, nunca atrás de um toque. */
export const CareWarning = () => {
  const styles = useStyles();
  return <Card title="Antes de seguir"><Text style={styles.body}>{CARE_WARNING}</Text><Text style={styles.body}>Durante o treino, pare na hora se sentir: {STOP_SIGNS.map((sign) => sign.charAt(0).toLowerCase() + sign.slice(1)).join('; ')}.</Text></Card>;
};

export function CareStep({ step, cloud }: { step: ReturnType<typeof useCareStep>; cloud: boolean }) {
  const styles = useStyles();
  const { saved, areas, signs, text, write, add, setAreas, setSigns, allow } = step;
  const brain = useBrain();
  const [busy, setBusy] = useState(false);
  const [found, setFound] = useState<string | null>(null);
  const read = async () => {
    if (busy) return;
    if (text.trim().length < 3) return setFound('Escreva o que você sente, com pelo menos três letras.');
    setBusy(true);
    const heard = cloud ? await brain.complete(buildCarePrompt(text)).then((answer) => readCare(answer, text), () => understand(text)) : understand(text);
    add(heard);
    const names = [...heard.areas.map((area) => areaOf(area).label), ...heard.signs.map((sign) => SIGNS.find(({ value }) => value === sign)!.label)];
    setFound(names.length ? `Entendi: ${names.join('; ')}. Confira abaixo e corrija se eu errei.` : 'Não reconheci um problema no texto. Marque abaixo o que mais se parece.');
    setBusy(false);
  };
  const blocked = blockText(signs);
  return (
    <>
      <Muted>Se nada incomoda, toque em Continuar. Se algo incomoda, o treino já vem com uma preparação e sem o que costuma irritar.</Muted>
      <Card title="O que incomoda?">
        <MultiChoice label="Marque um ou mais" options={AREAS} values={areas} onChange={(values) => setAreas(values as Area[])} />
        <TextField label="Ou conte com suas palavras" value={text} onChange={(value) => { if (!busy) write(value); }} multiline />
        <Button variant="quiet" label="Entender o que escrevi" busy={busy} onPress={read} />
        {found ? <Text accessibilityLiveRegion="polite" style={styles.body}>{found}</Text> : null}
        <Muted>{cloud ? 'O texto vai para a IA da Cloudflare, onde seus dados já ficam, e não é guardado pelo app. ' : ''}O que você marcar fica só neste aparelho.</Muted>
      </Card>
      {areas.length || signs.length ? (
        <Card title="Você tem algum destes sinais agora?">
          <MultiChoice label="Se não tem nenhum, deixe em branco" options={SIGNS} values={signs} onChange={(values) => setSigns(values as Sign[])} />
          <Alert>{blocked}</Alert>
        </Card>
      ) : null}
      {areas.filter((area) => saved?.worse[area]).map((area) => (
        <Card key={area} title={`${areaOf(area).label}: piorou da última vez`}>
          <Text style={styles.body}>Em {formatDate(saved!.worse[area]!)} você disse que piorou. Não vou repetir a sequência. O treino continua poupando essa parte, e o melhor é procurar um profissional.</Text>
          <ConfirmButton label="Já falei com um profissional" confirm="Pode voltar a sugerir" explanation="A sequência desta parte volta a aparecer nos treinos novos." onConfirm={() => allow(area)} />
        </Card>
      ))}
      {areas.length ? <Card title="Importante">{areas.map((area) => <Text key={area} style={styles.body}>{areaOf(area).label}: {areaOf(area).advice}</Text>)}</Card> : null}
      {areas.length ? <CareWarning /> : null}
    </>
  );
}

/** Depois de cada exercício da sequência. */
export function FeelingCard({ title, onFine, onWorse }: { title: string; onFine: () => void; onWorse: () => void }) {
  const styles = useStyles();
  return (
    <Card title={title}>
      <Text style={styles.body}>Como o seu corpo ficou depois deste exercício?</Text>
      <Button label="Igual ou melhor" onPress={onFine} />
      <Button variant="quiet" label="Piorou" onPress={onWorse} />
    </Card>
  );
}

/** Toma a tela do treino: a pessoa precisa ler antes de seguir. */
export function StopCard({ area, onEnd, onGoOn }: { area: Area | 'geral'; onEnd: () => void; onGoOn: () => void }) {
  const styles = useStyles();
  return (
    <>
      <Card title="Pare agora">
        <Alert>{area === 'geral' ? 'Não continue este exercício. Já tirei do treino as séries que faltavam.' : `Não continue os exercícios de ${areaOf(area).label.toLowerCase()}. Já tirei do treino os que faltavam.`}</Alert>
        <Text style={styles.body}>São só sugestões: podem ajudar ou não. Se piorou, não insista.</Text>
        <Text style={styles.cardTitle}>Procure um médico ou fisioterapeuta se tiver:</Text>
        {STOP_SIGNS.map((sign) => <Text key={sign} style={styles.body}>• {sign}</Text>)}
        <Muted>Com dor no peito, falta de ar ou desmaio, ligue 192 (SAMU).</Muted>
      </Card>
      <Button label="Encerrar o treino" onPress={onEnd} />
      <ConfirmButton label="A dor passou, quero seguir" confirm="Seguir com o resto" explanation="Siga só se a dor passou de verdade. Se ela voltar, pare." onConfirm={onGoOn} />
    </>
  );
}
