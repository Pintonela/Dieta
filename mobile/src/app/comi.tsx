import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { BarcodeReader, PlatePhoto } from '@/components/food-capture';
import { Choice, TextField } from '@/components/form';
import { Alert, Button, Card, formatNumber, LinkButton, More, Muted, Row, Screen, StateCard, SyncStatus, WithSnapshot } from '@/components/ui';
import { useOrbe } from '@/data/orbe-provider';
import { choiceUnit, extrasOn, foodFrom, inMeal, readGrams, recentExtras, repeatExtra, searchFoods, typedFood, yesterdayExtras, type DiaryFood, type FoodChoice } from '@/domain/diary';
import { localDateKey } from '@/domain/orbe-state';

const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
const messageOf = (cause: unknown) => (cause instanceof Error ? cause.message : 'Não foi possível somar.');
const kcalOf = (kcal: number | null) => (kcal === null ? '— kcal' : `${formatNumber(kcal)} kcal`);
const BLANK = { kcal: '', p: '', c: '', g: '' };

export default function ExtraScreen() {
  /** Vem do dia em branco: o que for somado fica nesta refeição de hoje. */
  const { refeicao } = useLocalSearchParams<{ refeicao?: string }>();
  const { addExtra, deleteExtra } = useOrbe();
  const [when, setWhen] = useState('hoje');
  /** Alimento à espera da confirmação para sair. */
  const [removing, setRemoving] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState<FoodChoice | null>(null);
  const [amount, setAmount] = useState('');
  const [byHand, setByHand] = useState<typeof BLANK | null>(null);
  const [capture, setCapture] = useState<'foto' | 'barras' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const now = new Date();
  const date = localDateKey(when === 'hoje' ? now : new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  const unit = picked ? choiceUnit(picked) : undefined;
  const reset = () => { setSearch(''); setPicked(null); setAmount(''); setByHand(null); setCapture(null); setError(null); };
  const choose = (choice: FoodChoice) => {
    const of = choiceUnit(choice);
    setPicked(choice);
    setAmount(String(of ? Math.max(1, Math.round(choice.usual / of.grams)) : Math.round(choice.usual)));
    setError(null);
  };
  /** Gramas do que está escrito; null enquanto o número não serve. */
  const grams = () => {
    try {
      return readGrams(amount) * (unit?.grams ?? 1);
    } catch {
      return null;
    }
  };
  const add = (create: () => DiaryFood) => {
    try {
      addExtra(date, inMeal(create(), refeicao));
      reset();
    } catch (cause) {
      setError(messageOf(cause));
    }
  };
  const field = (id: keyof typeof BLANK, label: string) => <TextField key={id} decimal label={label} maxLength={6} value={byHand?.[id] ?? ''} onChange={(value) => { setByHand({ ...BLANK, ...byHand, [id]: value }); setError(null); }} />;
  const weight = grams();
  return (
    <Screen title={refeicao ? `O que comi: ${refeicao}` : 'Comi algo fora do plano'} subtitle="Soma ao dia, e a sua dieta não muda" onBack={close}>
      <WithSnapshot>
        {(snapshot) => {
          if (snapshot.source !== 'cloud') return <StateCard text="Para anotar o que comeu, busque os dados da nuvem em Mais." action="Voltar" onPress={close} />;
          const extras = extrasOn(snapshot, date).filter(({ meal }) => !refeicao || meal === refeicao);
          const found = search.trim() ? searchFoods(snapshot, search) : [];
          const before = yesterdayExtras(snapshot).filter(({ meal }) => !refeicao || meal === refeicao);
          const again = search.trim() ? [] : recentExtras(snapshot).slice(0, 4);
          return (
            <>
              {picked ? (
                <Card title={picked.name}>
                  <TextField decimal label={unit ? `Quantos? (1 ${unit.label} tem ${unit.grams} g)` : 'Quantos gramas?'} maxLength={6} value={amount} onChange={(value) => { setAmount(value); setError(null); }} />
                  {weight ? <Row strong label="Vai somar" value={kcalOf(foodFrom(picked, weight).kcal)} /> : null}
                  <Alert>{error}</Alert>
                  <Button label="Somar ao dia" onPress={() => add(() => foodFrom(picked, readGrams(amount) * (unit?.grams ?? 1)))} />
                  <LinkButton label="Escolher outro" onPress={reset} />
                </Card>
              ) : capture === 'foto' ? <PlatePhoto snapshot={snapshot} onAdd={(foods) => { foods.forEach((food) => addExtra(date, inMeal(food, refeicao))); reset(); }} onBack={reset} />
              : capture === 'barras' ? <BarcodeReader onFound={(food) => { setCapture(null); choose(food); }} onBack={reset} />
              : byHand ? (
                <Card title="Escrever à mão">
                  <TextField label="O que você comeu?" maxLength={60} value={search} onChange={(value) => { setSearch(value); setError(null); }} />
                  {field('kcal', 'Calorias (kcal)')}
                  <Muted>Olhe no rótulo ou dê um palpite. Se não souber, deixe vazio: o alimento fica anotado, mas fora da soma.</Muted>
                  <More label="Informar os macros">{field('p', 'Proteína (g)')}{field('c', 'Carboidratos (g)')}{field('g', 'Gorduras (g)')}</More>
                  <Alert>{error}</Alert>
                  <Button label="Somar ao dia" onPress={() => add(() => typedFood({ name: search, ...byHand }))} />
                  <LinkButton label="Voltar à busca" onPress={() => { setByHand(null); setError(null); }} />
                </Card>
              ) : (
                <Card>
                  {refeicao ? null : <Choice required paired label="Quando?" options={[{ value: 'hoje', label: 'Hoje' }, { value: 'ontem', label: 'Ontem' }]} value={when} onChange={setWhen} />}
                  <Button icon={{ ios: 'camera', android: 'photo_camera', web: 'photo_camera' }} label="Tirar foto do prato" onPress={() => setCapture('foto')} />
                  <Button variant="quiet" icon={{ ios: 'mic', android: 'mic', web: 'mic' }} label="Contar o que comi" onPress={() => router.push({ pathname: '/conversa', params: { modo: 'comida', falar: when, ...(refeicao ? { refeicao } : {}) } })} />
                  <Button variant="quiet" icon={{ ios: 'barcode.viewfinder', android: 'barcode_scanner', web: 'barcode_scanner' }} label="Ler código de barras" onPress={() => setCapture('barras')} />
                  <TextField label="Ou busque pelo nome" maxLength={60} value={search} onChange={setSearch} />
                  {!search.trim() && when === 'hoje' && before.length > 1 ? <Button variant="quiet" label={`Repetir ${refeicao ? `${refeicao.toLowerCase()} de ontem` : 'tudo de ontem'} (${before.length} itens)`} onPress={() => { try { before.forEach((food) => addExtra(date, repeatExtra(food))); } catch (cause) { setError(messageOf(cause)); } }} /> : null}
                  {again.length ? <Muted>Comeu de novo? Um toque soma a mesma quantidade:</Muted> : null}
                  {again.map((food) => <Row key={food.id} label={food.name} detail={food.qty || undefined} value={`+ ${kcalOf(food.kcal)}`} hint="Soma ao dia a mesma quantidade" onPress={() => add(() => repeatExtra(food))} />)}
                  {found.map((choice) => <Row key={choice.name} label={choice.name} detail="Por 100 g" value={kcalOf(choice.per100.kcal)} hint="Escolhe este alimento" onPress={() => choose(choice)} />)}
                  {search.trim() && !found.length ? <Muted>Não está na lista. Escreva à mão: basta o nome e as calorias.</Muted> : null}
                  <Button variant="quiet" label="Escrever à mão" onPress={() => { setByHand(BLANK); setError(null); }} />
                  <Alert>{error}</Alert>
                </Card>
              )}
              {extras.length ? (
                <Card title={refeicao ? `Já somado: ${refeicao}` : when === 'hoje' ? 'Fora do plano hoje' : 'Fora do plano ontem'}>
                  {extras.map((food) => (
                    <View key={food.id}>
                      <Row label={food.name} detail={food.qty || undefined} value={kcalOf(food.kcal)} hint="Pergunta se quer tirar do dia" onPress={() => setRemoving(removing === food.id ? null : food.id)} />
                      {removing === food.id ? <><Button variant="danger" label={`Tirar ${food.name}`} onPress={() => { deleteExtra(date, food.id); setRemoving(null); }} /><Button variant="quiet" label="Manter" onPress={() => setRemoving(null)} /></> : null}
                    </View>
                  ))}
                </Card>
              ) : null}
              <SyncStatus />
            </>
          );
        }}
      </WithSnapshot>
    </Screen>
  );
}
