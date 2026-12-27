import { useState } from 'react';

import { DietPrint } from '@/components/diet-print';
import { Choice, MultiChoice, TextField } from '@/components/form';
import { Alert, Button, Card, formatNumber, LinkButton, Muted, Row } from '@/components/ui';
import { choiceUnit, foodFrom, readGrams, searchFoods, type FoodChoice } from '@/domain/diary';
import { ADHERENCE, BARRIERS, dayTotal, readIntake, recordedHabits, suggestsTreat, TRAINING_TIMES, type Adherence, type HabitFood, type Habits, type TrainingTime } from '@/domain/habits';
import { latestAssessment } from '@/domain/latest-assessment';
import { formatDate, localDateKey, type OrbeSnapshot } from '@/domain/orbe-state';

const messageOf = (cause: unknown) => (cause instanceof Error ? cause.message : 'Não foi possível somar.');
type Form = { source: string; typed: string; foods: HabitFood[]; adherence: string; barriers: string[]; training: string; treat: string };

/** Respostas de "O que você come hoje". Começa pelo diário e pelas respostas da última vez. */
export function useHabits(snapshot: OrbeSnapshot) {
  const [recorded] = useState(() => recordedHabits(snapshot));
  const saved = snapshot.habits;
  const usual = suggestsTreat(latestAssessment(snapshot)?.body);
  const [form, setForm] = useState<Form>(() => ({
    source: recorded ? 'diary' : saved?.source && saved.source !== 'diary' ? saved.source : '',
    typed: saved?.source === 'typed' && saved.kcal ? String(saved.kcal) : '', foods: saved?.foods ?? [],
    adherence: recorded?.adherence ?? saved?.adherence ?? '', barriers: saved?.barriers ?? [], training: saved?.training ?? '', treat: (saved?.treat ?? usual) ? 'sim' : 'nao',
  }));
  /** Lança a explicação quando algo escrito não serve; sem nenhuma resposta, devolve `undefined`. */
  const read = (): Habits | undefined => {
    if (form.source === 'print') throw new Error('Falta o print da dieta: envie, confira e toque em “Está certo, usar”. Ou escolha outra resposta.');
    const kcal = form.source === 'diary' ? recorded?.kcal ?? null : form.source === 'typed' ? readIntake(form.typed) : form.source === 'day' ? dayTotal(form.foods) : null;
    if (!kcal && !form.adherence && !form.barriers.length && !form.foods.length && !form.training && (form.treat === 'sim') === usual) return undefined;
    return { date: localDateKey(), kcal, source: kcal ? (form.source as Habits['source']) : null, foods: form.foods, adherence: (form.adherence || null) as Adherence | null, barriers: form.barriers, ...(form.training ? { training: form.training as TrainingTime } : {}), treat: form.treat === 'sim' };
  };
  return { form, change: (values: Partial<Form>) => setForm((current) => ({ ...current, ...values })), recorded, saved, read };
}

export function HabitsStep({ snapshot, habits: { form, change, recorded, saved } }: { snapshot: OrbeSnapshot; habits: ReturnType<typeof useHabits> }) {
  return (
    <>
      <Card title="Quanto você come hoje?" help="A dieta nova parte do que você já faz. Uma mudança menor costuma ser mais fácil de manter. Nada aqui é obrigatório.">
        {saved && !recorded ? <Muted>Suas respostas de {formatDate(saved.date)} já estão aqui. Mude o que for diferente.</Muted> : null}
        <Choice label="Como você quer responder?" value={form.source} onChange={(source) => change({ source })} options={[
          ...(recorded ? [{ value: 'diary', label: 'Usar meu diário' }] : []),
          ...(snapshot.source === 'cloud' ? [{ value: 'print', label: 'Enviar print da minha dieta' }] : []),
          { value: 'day', label: 'Montar um dia comum' }, { value: 'typed', label: 'Sei as calorias' }, { value: 'unknown', label: 'Não sei' },
        ]} />
        {form.source === 'diary' && recorded ? <Muted>Pelo seu diário, você come cerca de {formatNumber(recorded.kcal)} kcal por dia. É a média de {recorded.days} dias completos das últimas duas semanas.</Muted> : null}
        {form.source === 'typed' ? <TextField numeric label="Calorias por dia" maxLength={4} value={form.typed} onChange={(typed) => change({ typed })} /> : null}
        {form.source === 'unknown' ? <Muted>Tudo bem. A dieta parte só da sua avaliação.</Muted> : null}
      </Card>
      {form.source === 'print' ? <DietPrint snapshot={snapshot} onUse={(foods) => change({ source: 'day', foods })} /> : null}
      {form.source === 'day' ? <CommonDay snapshot={snapshot} foods={form.foods} onChange={(foods) => change({ foods })} /> : null}
      <Card title="Seguir a dieta">
        <Choice paired label="Quando faz dieta, você consegue seguir?" value={form.adherence} onChange={(adherence) => change({ adherence })} options={ADHERENCE} />
        {recorded?.adherence ? <Muted>Pelo seu diário, você ficou perto da dieta em {recorded.followed} de {recorded.days} dias.</Muted> : null}
        <Choice paired label="Quando você treina? (opcional)" value={form.training} onChange={(training) => change({ training })} options={TRAINING_TIMES} />
        <Choice paired label="Quer um doce ou lanche gostoso por dia?" value={form.treat} onChange={(treat) => change({ treat })} options={[{ value: 'sim', label: 'Sim, pequeno' }, { value: 'nao', label: 'Não' }]} />
        <Muted>Ele já entra na conta das calorias. Uma dieta com algo de que você gosta é mais fácil de manter por muito tempo.</Muted>
        <MultiChoice label="O que mais atrapalha? (opcional)" options={BARRIERS.map(({ value, label }) => ({ value, label }))} values={form.barriers} onChange={(barriers) => change({ barriers })} />
      </Card>
    </>
  );
}

function CommonDay({ snapshot, foods, onChange }: { snapshot: OrbeSnapshot; foods: HabitFood[]; onChange: (foods: HabitFood[]) => void }) {
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState<FoodChoice | null>(null);
  const [amount, setAmount] = useState('');
  const [error, setError] = useState<string | null>(null);
  const unit = picked ? choiceUnit(picked) : undefined;
  const reset = () => { setSearch(''); setPicked(null); setAmount(''); setError(null); };
  const choose = (choice: FoodChoice) => {
    const of = choiceUnit(choice);
    setPicked(choice);
    setAmount(String(of ? Math.max(1, Math.round(choice.usual / of.grams)) : Math.round(choice.usual)));
    setError(null);
  };
  const add = () => {
    try {
      const { name, qty, kcal } = foodFrom(picked!, readGrams(amount) * (unit?.grams ?? 1));
      onChange([...foods, { name, key: picked!.key, qty, kcal }].slice(0, 40));
      reset();
    } catch (cause) {
      setError(messageOf(cause));
    }
  };
  const total = foods.reduce((sum, { kcal }) => sum + (kcal ?? 0), 0);
  return (
    <Card title="Um dia comum" help="Coloque tudo o que você come e bebe em um dia normal, do café ao último lanche. Óleo, açúcar, refrigerante e beliscos também contam.">
      {foods.map((food, index) => (
        <Row key={`${index}-${food.name}`} label={food.name} detail={`${food.meal ? `${food.meal} · ` : ''}${food.qty} · Toque para tirar`} value={food.kcal === null ? '— kcal' : `${formatNumber(food.kcal)} kcal`} hint="Tira do dia comum" onPress={() => onChange(foods.filter((_, at) => at !== index))} />
      ))}
      {foods.length ? <Row strong label="Total do dia" value={`${formatNumber(total)} kcal`} /> : null}
      {picked ? (
        <>
          <TextField decimal label={`${picked.name}: ${unit ? `quantos? (1 ${unit.label} tem ${unit.grams} g)` : 'quantos gramas?'}`} maxLength={6} value={amount} onChange={(value) => { setAmount(value); setError(null); }} />
          <Alert>{error}</Alert>
          <Button label="Colocar no dia" onPress={add} />
          <LinkButton label="Escolher outro" onPress={reset} />
        </>
      ) : (
        <>
          <TextField label={foods.length ? 'O que mais?' : 'O que você come?'} maxLength={60} value={search} onChange={setSearch} />
          {search.trim() ? searchFoods(snapshot, search, 6).map((choice) => <Row key={choice.name} label={choice.name} detail="Por 100 g" value={`${formatNumber(choice.per100.kcal)} kcal`} hint="Escolhe este alimento" onPress={() => choose(choice)} />) : <Muted>Escreva o começo do nome, como “arroz”, “pão” ou “banana”.</Muted>}
          {search.trim() && !searchFoods(snapshot, search, 1).length ? <Muted>Não está na lista. Procure algo parecido.</Muted> : null}
        </>
      )}
    </Card>
  );
}
