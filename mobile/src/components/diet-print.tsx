import { useState } from 'react';

import { TextField } from '@/components/form';
import { Alert, Button, Card, formatNumber, LinkButton, Muted, Row, StateCard } from '@/components/ui';
import { AI_TIMEOUT_MS, buildDietPrintScript, describeNutriFailure } from '@/data/cloud-brain';
import { useOrbe } from '@/data/orbe-provider';
import { pickPhotos } from '@/data/pick-photos';
import { choiceUnit, foodFrom, foodNames, readGrams } from '@/domain/diary';
import type { HabitFood } from '@/domain/habits';
import type { OrbeSnapshot } from '@/domain/orbe-state';
import { joinPrints, parseDietPrint, type PrintItem } from '@/domain/plate';

const MAX_PRINTS = 4;
const messageOf = (cause: unknown) => (cause instanceof Error ? cause.message : 'Não foi possível concluir.');

/** Print da dieta atual → a IA lê → a pessoa confere → vira o ponto de partida da dieta nova. */
export function DietPrint({ snapshot, onUse }: { snapshot: OrbeSnapshot; onUse: (foods: HabitFood[]) => void }) {
  const { readTraining } = useOrbe();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<PrintItem[] | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [typed, setTyped] = useState('');

  const look = async (source: 'camera' | 'library') => {
    setError(null);
    try {
      const images = await pickPhotos(source, MAX_PRINTS, 'text');
      if (!images.length) return;
      const found: PrintItem[][] = [];
      let problem: string | null = null;
      for (const [index, image] of images.entries()) {
        setBusy(images.length > 1 ? `Lendo a imagem ${index + 1} de ${images.length}…` : 'Lendo a sua dieta…');
        try {
          const result = await readTraining(buildDietPrintScript(image, foodNames(snapshot)), AI_TIMEOUT_MS);
          if (result.type !== 'loaded') throw new Error(describeNutriFailure(result));
          found.push(parseDietPrint(String(JSON.parse(result.body).text), snapshot));
        } catch (cause) {
          problem = images.length > 1 ? `Imagem ${index + 1}: ${messageOf(cause)}` : messageOf(cause);
        }
      }
      setError(problem);
      if (found.length) setItems(joinPrints(found));
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setBusy(null);
    }
  };
  if (busy) return <StateCard busy text={busy} />;
  if (!items) {
    return (
      <Card title="Print da sua dieta" help="Serve o print de outro app, a foto da dieta no papel ou da receita do nutricionista. Mande um dia comum inteiro, em até 4 imagens.">
        <Muted>Mande um dia inteiro, em até {MAX_PRINTS} imagens. O Norbi lê, você confere, e a dieta nova parte dela.</Muted>
        <Alert>{error}</Alert>
        <Button label="Escolher os prints" onPress={() => look('library')} />
        <Button variant="quiet" label="Tirar foto do papel" onPress={() => look('camera')} />
        <Muted>Corte nomes e outros dados pessoais antes. A imagem vai para a IA da Cloudflare só para esta leitura, e o Norbi não a guarda.</Muted>
      </Card>
    );
  }
  const rows = items.map(({ food, grams }) => foodFrom(food, grams));
  const total = rows.reduce((sum, { kcal }) => sum + (kcal ?? 0), 0);
  const guessed = items.some((item) => item.guessed || !item.measured);
  const fix = () => {
    try {
      const unit = choiceUnit(items[open!].food);
      const grams = readGrams(typed) * (unit?.grams ?? 1);
      setItems(items.map((item, index) => (index === open ? { ...item, grams, measured: true } : item)));
      setOpen(null);
      setError(null);
    } catch (cause) {
      setError(messageOf(cause));
    }
  };
  const start = (index: number) => {
    const unit = choiceUnit(items[index].food);
    setTyped(String(Math.round((items[index].grams / (unit?.grams ?? 1)) * 10) / 10).replace('.', ','));
    setOpen(index);
    setError(null);
  };
  const meals = [...new Set(items.map(({ meal }) => meal))];
  return (
    <>
      <Card title="Foi isto que eu li">
        <Muted>Confira com a sua dieta. Toque em um alimento para corrigir ou tirar.{guessed ? ' O que tem “estimado” é palpite da IA.' : ''}</Muted>
      </Card>
      {meals.map((meal) => (
        <Card key={meal} title={meal || 'Sem refeição informada'}>
          {items.map((item, index) => {
            if (item.meal !== meal) return null;
            if (index !== open) return <Row key={index} label={item.food.name} detail={`${rows[index].qty}${item.measured && !item.guessed ? '' : ' · estimado'}`} value={`${formatNumber(rows[index].kcal ?? 0)} kcal`} hint="Corrige ou tira" onPress={() => start(index)} />;
            const unit = choiceUnit(item.food);
            return (
              <Card key={index} title={item.food.name}>
                <TextField decimal label={unit ? `Quantos? (1 ${unit.label} tem ${unit.grams} g)` : 'Quantos gramas?'} maxLength={6} value={typed} onChange={(value) => { setTyped(value); setError(null); }} />
                <Alert>{error}</Alert>
                <Button label="Corrigir" onPress={fix} />
                <Button variant="quiet" label="Tirar da lista" onPress={() => { setItems(items.filter((_, position) => position !== index)); setOpen(null); setError(null); }} />
              </Card>
            );
          })}
        </Card>
      ))}
      <Card>
        <Row strong label="Total do dia" value={`${formatNumber(total)} kcal`} />
        <Muted>Faltou algo? No próximo passo dá para acrescentar.</Muted>
        {open === null ? <Alert>{error}</Alert> : null}
        {items.length ? <Button label="Está certo, usar" onPress={() => onUse(items.map(({ meal }, index) => ({ name: rows[index].name, key: rows[index].key, qty: rows[index].qty, kcal: rows[index].kcal, ...(meal ? { meal } : {}) })))} /> : null}
        <LinkButton label="Mandar outras imagens" onPress={() => { setItems(null); setOpen(null); setError(null); }} />
      </Card>
    </>
  );
}
