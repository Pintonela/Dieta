import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { Choice, TextField } from '@/components/form';
import { Alert, Button, Card, CheckRow, formatNumber, LinkButton, Muted, Row, useStyles } from '@/components/ui';
import { useOrbe } from '@/data/orbe-provider';
import { assertPlanFood, foodOf, pickChoice, problemOf, wantedOption, writeByHand, type DraftItem, type PlanFood, type SwapPlace } from '@/domain/chat';
import { choiceUnit, extrasOn, inMeal } from '@/domain/diary';
import { isBlankDay } from '@/domain/day-note';
import { DAYS, formatDate, localDateKey } from '@/domain/orbe-state';
import { findFood } from '@/domain/quantity';
import type { SwapOption } from '@/domain/swap-table';
import { redMeatAfter, swapOptionsOf } from '@/domain/swaps';

/** Rascunhos do Norbi: nada é gravado antes de "Confirmar", e "Desfazer" vale enquanto a conversa está aberta. */
const messageOf = (cause: unknown) => (cause instanceof Error ? cause.message : 'Não foi possível salvar.');
const kcalOf = (kcal: number | null) => (kcal === null ? '— kcal' : `${formatNumber(kcal)} kcal`);
const whenOf = (date: string) => (date === localDateKey() ? 'hoje' : `em ${formatDate(date)}`);

type Undo = () => void;
/** Mensagem de erro da ação, ou null quando deu certo. Fora do componente: o React Compiler não otimiza `throw` em `try`. */
function attempt(action: () => void): string | null {
  try {
    action();
    return null;
  } catch (cause) {
    return messageOf(cause);
  }
}

function Saved({ text, undone, onUndo }: { text: string; undone: string; onUndo: Undo }) {
  const styles = useStyles();
  const [state, setState] = useState<'saved' | 'undone'>('saved');
  const [error, setError] = useState<string | null>(null);
  const undo = () => {
    const problem = attempt(onUndo);
    setError(problem);
    if (!problem) setState('undone');
  };
  return (
    <Card>
      <Text accessibilityLiveRegion="polite" style={styles.body}>{state === 'saved' ? `✓ ${text}` : undone}</Text>
      <Alert>{error}</Alert>
      {state === 'saved' ? <Button variant="quiet" label="Desfazer" onPress={undo} /> : null}
    </Card>
  );
}

function Dropped() {
  return <Card><Muted>Tudo bem, não anotei nada.</Muted></Card>;
}

/** Marca no plano por refeição; o envio leva todas juntas. */
function useMarks() {
  const { setConsumed } = useOrbe();
  return (foods: PlanFood[], done: boolean) => {
    for (const mealId of new Set(foods.map((food) => food.mealId))) setConsumed(mealId, foods.filter((food) => food.mealId === mealId).map(({ index }) => index), done);
  };
}

export function FoodDraft({ date, initial: heard }: { date: string; initial: DraftItem[] }) {
  const { snapshot, addExtra, deleteExtra } = useOrbe();
  /** Veio do dia em branco: vale a refeição que estava aberta. */
  const { refeicao } = useLocalSearchParams<{ refeicao?: string }>();
  const mark = useMarks();
  // Com o dia em branco não há plano para marcar: tudo é somado.
  const blank = isBlankDay(snapshot?.diary, date);
  const initial: DraftItem[] = blank ? heard.map((item) => ({ ...item, planned: [], source: 'extra' })) : heard;
  const [items, setItems] = useState(initial);
  const [editing, setEditing] = useState(() => initial.some(problemOf));
  const [state, setState] = useState<'open' | 'dropped' | { ids: string[]; plan: PlanFood[]; names: string }>('open');
  const [error, setError] = useState<string | null>(null);
  if (state === 'dropped' || !items.length) return <Dropped />;

  const planOf = (item: DraftItem) => (typeof item.source === 'number' ? [item.planned[item.source]] : []);
  if (state !== 'open') {
    return (
      <Saved
        text={`Anotei ${whenOf(date)}: ${state.names}.`}
        undone="Desfeito. Nada disso conta no dia."
        onUndo={() => {
          if (snapshot) assertPlanFood(snapshot, date, state.plan);
          state.ids.forEach((id) => deleteExtra(date, id));
          mark(state.plan, false);
        }}
      />
    );
  }

  const change = (next: DraftItem) => { setItems(items.map((item) => (item.id === next.id ? next : item))); setError(null); };
  const check = () => {
    const missing = items.find(problemOf);
    setError(missing ? `${missing.said}: ${problemOf(missing)}` : null);
    if (!missing) setEditing(false);
  };
  const save = () => {
    const plan = items.flatMap(planOf);
    const ids: string[] = [];
    const problem = attempt(() => {
      if (snapshot) assertPlanFood(snapshot, date, plan);
      // Dois nomes para o mesmo alimento do plano marcariam um só: o segundo sumiria sem aviso.
      if (new Set(plan.map(({ mealId, index }) => `${mealId}:${index}`)).size < plan.length) throw new Error('O mesmo alimento do plano aparece duas vezes. Toque em Corrigir.');
      const foods = items.filter(({ source }) => source === 'extra').map((item) => foodOf(item));
      foods.forEach((food) => { addExtra(date, date === localDateKey() ? inMeal(food, food.meal ?? refeicao) : food); ids.push(food.id); });
      mark(plan, true);
    });
    setError(problem);
    if (!problem) setState({ ids, plan, names: items.map((item) => planOf(item)[0]?.name ?? item.choice?.name ?? item.said).join(', ') });
  };

  if (editing) {
    return (
      <Card title={`O que você comeu ${whenOf(date)}`}>
        {items.map((item) => <ItemEditor key={item.id} item={item} onChange={change} onRemove={() => setItems(items.filter(({ id }) => id !== item.id))} />)}
        <Alert>{error}</Alert>
        <Button label="Pronto, quero conferir" onPress={check} />
        <LinkButton label="Deixar para lá" onPress={() => setState('dropped')} />
      </Card>
    );
  }
  const already = snapshot ? extrasOn(snapshot, date).filter(({ name }) => items.some((item) => item.source === 'extra' && (item.choice?.name ?? item.said) === name)) : [];
  return (
    <Card title={`Posso anotar ${whenOf(date)}?`}>
      {items.map((item) => {
        const [plan] = planOf(item);
        const food = plan ? null : foodOf(item);
        return <Row key={item.id} label={plan?.name ?? food!.name} detail={plan ? `${plan.quantity} · ${plan.title}, do seu plano` : [food!.qty, blank ? refeicao : 'fora do plano'].filter(Boolean).join(' · ')} value={kcalOf(plan ? plan.kcal : food!.kcal)} />;
      })}
      {items.some((item) => item.source === 'extra' && item.byHand) ? <Muted>O que não está na tabela conta só com as calorias que você informou. Com “—”, fica anotado, mas fora da soma.</Muted> : null}
      {already.length ? <Muted>Atenção: {already.map(({ name }) => name).join(', ')} já foi somado nesse dia.</Muted> : null}
      <Alert>{error}</Alert>
      <Button label="Confirmar" onPress={save} />
      <Button variant="quiet" label="Corrigir" onPress={() => { setEditing(true); setError(null); }} />
      <LinkButton label="Deixar para lá" onPress={() => setState('dropped')} />
    </Card>
  );
}

function ItemEditor({ item, onChange, onRemove }: { item: DraftItem; onChange: (item: DraftItem) => void; onRemove: () => void }) {
  const styles = useStyles();
  const unit = item.choice && item.byUnit ? choiceUnit(item.choice) : undefined;
  const { measure } = item.heard;
  return (
    <View style={styles.section}>
      <Text style={styles.cardTitle}>{item.said}</Text>
      {item.planned.length ? (
        <Choice required label="De onde veio?" value={item.source === null ? '' : String(item.source)}
          options={[...item.planned.map(({ title, quantity }, index) => ({ value: String(index), label: `Do plano: ${title} (${quantity})` })), { value: 'extra', label: 'Foi a mais' }]}
          onChange={(value) => onChange({ ...item, source: value === 'extra' ? 'extra' : Number(value) })} />
      ) : null}
      {item.source === 'extra' ? (
        <>
          {item.options.length ? (
            <Choice required label="Qual destes?" value={item.byHand ? 'outro' : item.choice?.name ?? ''}
              options={[...item.options.map(({ name }) => ({ value: name, label: name })), { value: 'outro', label: 'Nenhum destes' }]}
              onChange={(value) => onChange(value === 'outro' ? writeByHand(item) : pickChoice(item, item.options.find(({ name }) => name === value)!))} />
          ) : <Muted>Não está na minha tabela, e não vou chutar as calorias.</Muted>}
          {item.byHand ? <TextField decimal label="Quantas calorias ao todo? Olhe o rótulo, ou deixe vazio se não souber" maxLength={6} value={item.kcal} onChange={(kcal) => onChange({ ...item, kcal })} /> : null}
          {item.choice ? (
            <TextField decimal label={unit ? `Quantos? (1 ${unit.label} tem ${unit.grams} g)` : measure ? `Quantos gramas deram ${measure}?` : 'Quantos gramas?'} maxLength={6} value={item.amount} onChange={(amount) => onChange({ ...item, amount })} />
          ) : null}
        </>
      ) : null}
      <LinkButton label="Tirar da lista" onPress={onRemove} />
    </View>
  );
}

/** Refeição inteira do plano: tudo começa marcado, e a pessoa tira o que não comeu. */
export function MealDraft({ date, title, foods }: { date: string; title: string; foods: PlanFood[] }) {
  const { snapshot } = useOrbe();
  const mark = useMarks();
  const [off, setOff] = useState<number[]>([]);
  const [state, setState] = useState<'open' | 'saved' | 'dropped'>('open');
  const [error, setError] = useState<string | null>(null);
  const eaten = foods.filter(({ index }) => !off.includes(index));
  if (state === 'dropped') return <Dropped />;
  if (state === 'saved') return <Saved text={`Marquei ${title}: ${eaten.map(({ name }) => name).join(', ')}.`} undone="Desfeito. Os alimentos ficaram desmarcados." onUndo={() => { if (snapshot) assertPlanFood(snapshot, date, eaten); mark(eaten, false); }} />;
  const save = () => {
    const problem = attempt(() => {
      if (!eaten.length) throw new Error('Marque pelo menos um alimento.');
      if (snapshot) assertPlanFood(snapshot, date, eaten);
      mark(eaten, true);
    });
    setError(problem);
    if (!problem) setState('saved');
  };
  return (
    <Card title={`Você comeu tudo? ${title}`}>
      <Muted>Toque no que você não comeu, para desmarcar.</Muted>
      {foods.map(({ index, name, quantity, kcal }) => (
        <CheckRow key={index} label={name} detail={quantity} value={kcalOf(kcal)} checked={!off.includes(index)} onPress={() => setOff(off.includes(index) ? off.filter((entry) => entry !== index) : [...off, index])} />
      ))}
      <Alert>{error}</Alert>
      <Button label="Confirmar" onPress={save} />
      <LinkButton label="Deixar para lá" onPress={() => setState('dropped')} />
    </Card>
  );
}

export function SwapDraft({ places, wanted }: { places: SwapPlace[]; wanted: string | null }) {
  const { snapshot, swapFood } = useOrbe();
  const [place, setPlace] = useState<SwapPlace | null>(places.length === 1 ? places[0] : null);
  const [option, setOption] = useState<SwapOption | null>(() => (places.length === 1 ? wantedOption(places[0].options, wanted) : null));
  const [state, setState] = useState<'open' | 'saved' | 'dropped'>('open');
  const [error, setError] = useState<string | null>(null);
  if (state === 'dropped') return <Card><Muted>Tudo bem, a dieta continua como estava.</Muted></Card>;
  const day = DAYS.find(({ id }) => id === (place ?? places[0])?.day)?.name.toLowerCase();

  if (!place) {
    if (!places.length) return <Card><Muted>Não há alimento da dieta de hoje com troca pronta que ainda não tenha sido comido.</Muted></Card>;
    return (
      <Card title="Qual você quer trocar?">
        {places.map((entry) => <Row key={`${entry.mealId}:${entry.index}`} label={entry.name} detail={`${entry.title} · ${entry.quantity}`} value={kcalOf(entry.kcal)} hint="Mostra as opções de troca" onPress={() => { setPlace(entry); setOption(wantedOption(entry.options, wanted)); }} />)}
        <LinkButton label="Deixar para lá" onPress={() => setState('dropped')} />
      </Card>
    );
  }
  const target = { day: place.day, mealId: place.mealId, index: place.index };
  /** O alimento daquela posição precisa ser o que está na tela. */
  const expect = (name: string) => {
    if (!snapshot || findFood(snapshot, target)?.name !== name) throw new Error('A sua dieta mudou. Peça a troca de novo.');
  };
  if (state === 'saved' && option) {
    return (
      <Saved text={`Troquei ${place.name} por ${option.name} (${option.qty}). ${place.title}, ${day}.`} undone={`Desfeito. ${place.name} voltou para a dieta.`}
        onUndo={() => {
          expect(option.name);
          const item = findFood(snapshot!, target)!;
          // Se já era uma troca, volta para ela, e não para o alimento de antes.
          const before = item.original?.name === place.name ? null : swapOptionsOf(item, target.mealId).find(({ name }) => name === place.name);
          if (before === undefined) throw new Error('Não consigo desfazer daqui. Troque pela aba Dieta.');
          swapFood(target, before, false);
        }} />
    );
  }
  if (!option) {
    return (
      <Card title={`No lugar de ${place.name}`}>
        <Muted>{wanted ? `“${wanted}” não está entre as trocas prontas. ` : ''}{place.title} · {place.quantity} · {kcalOf(place.kcal)}</Muted>
        {place.options.map((entry) => <Row key={entry.name} label={entry.name} detail={`${entry.qty} · proteína ${formatNumber(entry.p, 1)} g`} value={kcalOf(entry.kcal)} hint="Escolhe esta troca" onPress={() => { setOption(entry); setError(null); }} />)}
        <LinkButton label={places.length > 1 ? 'Escolher outro alimento' : 'Deixar para lá'} onPress={() => (places.length > 1 ? setPlace(null) : setState('dropped'))} />
      </Card>
    );
  }
  const red = snapshot && findFood(snapshot, target)?.name === place.name ? redMeatAfter(snapshot, target, option, false) : null;
  const save = () => {
    const problem = attempt(() => { expect(place.name); swapFood(target, option, false); });
    setError(problem);
    if (!problem) setState('saved');
  };
  return (
    <Card title="Posso trocar?">
      <Row label={`Sai: ${place.name}`} detail={`${place.title} · ${place.quantity}`} value={kcalOf(place.kcal)} />
      <Row label={`Entra: ${option.name}`} detail={option.qty} value={kcalOf(option.kcal)} />
      <Muted>Vale só para {place.title} de {day}, todas as semanas, até você trocar de volta.</Muted>
      {red ? <Muted>A semana ficaria com {red} g de carne vermelha. A recomendação é não passar de 500 g.</Muted> : null}
      <Alert>{error}</Alert>
      <Button label="Confirmar" onPress={save} />
      <Button variant="quiet" label="Corrigir" onPress={() => { setOption(null); setError(null); }} />
      <LinkButton label="Deixar para lá" onPress={() => setState('dropped')} />
    </Card>
  );
}
