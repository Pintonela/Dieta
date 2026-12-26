import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { Alert, Button, Card, ConfirmButton, formatNumber, LinkButton, MacroRow, MenuTile, More, Muted, Row, Screen, useStyles, SyncStatus, WithSnapshot } from '@/components/ui';
import { WeekBars } from '@/components/week-bars';
import { useOrbe } from '@/data/orbe-provider';
import { useNow } from '@/data/use-now';
import { hasUnknownFood, hasUnknownMacros, isFreeMeal, isUnknownFood } from '@/domain/free-meal';
import { dayIdOf, DAYS, plannedForDay, sumMacros, type DayId } from '@/domain/orbe-state';
import { lowDietWarning } from '@/domain/projection';
import { canEditQuantity } from '@/domain/quantity';

export default function PlanScreen() {
  const styles = useStyles();
  const today = dayIdOf(useNow()[0]);
  // Sem escolha, acompanha o dia: quem deixa o app aberto de um dia para o outro vê o dia certo.
  const [picked, setSelected] = useState<DayId | null>(null);
  const selected = picked ?? today;
  const { revertDay } = useOrbe();
  const [error, setError] = useState<string | null>(null);
  return (
    <Screen scene="prato" title="Dieta" subtitle="Escolha o dia para ver as refeições">
      <WithSnapshot>
        {(snapshot) => {
          const values: Partial<Record<DayId, number>> = {};
          for (const { id } of DAYS) {
            const kcal = plannedForDay(snapshot, id).kcal;
            // Dia só com refeição livre sem calorias: o total é desconhecido, e não zero.
            if (snapshot.mealsByDay[id]?.length && (kcal > 0 || !hasUnknownFood(snapshot.mealsByDay[id]))) values[id] = kcal;
          }
          const totals = Object.values(values);
          const plannedDays = DAYS.filter(({ id }) => snapshot.mealsByDay[id]?.length).length;
          const meals = snapshot.mealsByDay[selected] ?? [];
          const macros = plannedForDay(snapshot, selected);
          const editable = snapshot.source === 'cloud';
          const saved = snapshot.plan?.settings[selected];
          const undo = () => {
            try {
              revertDay(selected);
              setError(null);
            } catch (cause) {
              setError(cause instanceof Error ? cause.message : 'Não foi possível desfazer.');
            }
          };
          return (
            <>
              <Card>
                <WeekBars values={values} selected={selected} today={today} onSelect={(day) => { setSelected(day); setError(null); }} />
                <View style={styles.row}>
                  <Text accessibilityRole="header" style={[styles.cardTitle, styles.rowLabel]}>{DAYS.find((day) => day.id === selected)?.name}</Text>
                  {meals.length ? <Text style={styles.big}>{values[selected] === undefined ? '—' : formatNumber(macros.kcal)} <Text style={styles.unit}>kcal</Text></Text> : null}
                </View>
                {meals.length ? null : <Muted>Não há dieta planejada para este dia.</Muted>}
                {DAYS.some(({ id }) => hasUnknownFood(snapshot.mealsByDay[id])) ? <Muted>Refeições livres sem calorias informadas ficam fora das somas.</Muted> : null}
                <Alert>{lowDietWarning(snapshot)}</Alert>
                {meals.length && editable ? <Muted>Toque em um alimento para mudar a quantidade, trocar ou tirar.</Muted> : null}
                {editable ? <SyncStatus /> : <Muted>Para mudar a dieta, busque os dados da nuvem em Mais.</Muted>}
                {meals.length ? (
                  <More label="Ver mais sobre este dia">
                    <MacroRow macros={macros} />
                    {hasUnknownMacros(meals) ? <Muted>Proteína, carboidratos e gorduras da refeição livre não entram nesta conta.</Muted> : null}
                    {saved?.kcal ? <Muted>Meta salva para este dia: {formatNumber(saved.kcal)} kcal.</Muted> : null}
                    {totals.length ? <Muted>Média da semana: {formatNumber(totals.reduce((sum, value) => sum + value, 0) / totals.length)} kcal por dia, em {totals.length} {totals.length === 1 ? 'dia' : 'dias'}.</Muted> : null}
                  </More>
                ) : null}
              </Card>
              {meals.map((meal) => (
                  <Card key={meal.id}>
                    <View style={styles.row}>
                      <View style={styles.rowLabel}>
                        <Text accessibilityRole="header" style={styles.mealTitle}>{meal.title}</Text>
                        {meal.time ? <Text style={styles.small}>{meal.time}</Text> : null}
                      </View>
                      <Text style={styles.mealKcal}>{hasUnknownFood([meal]) ? '—' : formatNumber(sumMacros(meal.items).kcal)} <Text style={styles.unit}>kcal</Text></Text>
                    </View>
                    {meal.items.map((item, index) => (
                      <Row
                        key={index}
                        label={item.name}
                        detail={item.quantity}
                        value={isUnknownFood(item) ? '— kcal' : `${formatNumber(item.kcal)} kcal`}
                        hint="Muda a quantidade, troca ou tira o alimento"
                        onPress={editable && !isFreeMeal(meal) ? () => router.push({ pathname: '/editar', params: { day: selected, mealId: meal.id, index } }) : undefined}
                      />
                    ))}
                    {editable && !isFreeMeal(meal) && meal.items.some(canEditQuantity) ? <Button variant="quiet" label="Editar refeição" onPress={() => router.push({ pathname: '/refeicao', params: { day: selected, mealId: meal.id } })} /> : null}
                    {editable && meal.items.length ? <LinkButton label={isFreeMeal(meal) ? 'Mudar refeição livre' : 'Tornar refeição livre'} onPress={() => router.push({ pathname: '/livre', params: { day: selected, mealId: meal.id } })} /> : null}
                  </Card>
              ))}
              {editable ? (
                <>
                  <Text accessibilityRole="header" style={styles.cardTitle}>Mudar minha dieta</Text>
                  {meals.length ? <MenuTile highlight icon={{ ios: 'slider.horizontal.3', android: 'tune', web: 'tune' }} label="Ajustar para minha meta" detail="Muda as quantidades deste dia" onPress={() => router.push({ pathname: '/ajustar', params: { day: selected } })} /> : null}
                  <MenuTile icon={{ ios: 'doc.on.doc', android: 'content_copy', web: 'content_copy' }} label="Copiar e modelos" detail="Repetir este dia ou usar uma dieta salva" onPress={() => router.push({ pathname: '/modelos', params: { day: selected } })} />
                  <MenuTile icon={{ ios: 'bubble.left.and.bubble.right', android: 'forum', web: 'forum' }} label="Norbi" detail="Dieta nova, perguntas e estudos" onPress={() => router.push('/nutri')} />
                  {snapshot.plan?.revertible.includes(selected) ? (
                    <ConfirmButton key={selected} label="Voltar à dieta anterior" explanation="O dia volta a ser como era antes da última mudança de dieta. A versão de agora não fica guardada." confirm="Voltar à anterior" onConfirm={undo} />
                  ) : null}
                  <Alert>{error}</Alert>
                </>
              ) : null}
              {plannedDays ? <MenuTile icon={{ ios: 'cart', android: 'shopping_cart', web: 'shopping_cart' }} label="Lista de compras" detail="O que a semana pede, por seção" onPress={() => router.push('/compras')} /> : null}
              {meals.length || (editable && plannedDays > 1) ? (
                <More label="Avançado">
                  {meals.length ? <MenuTile icon={{ ios: 'chart.bar', android: 'bar_chart', web: 'bar_chart' }} label="Todos os nutrientes" detail="Fibras, vitaminas e minerais deste dia" onPress={() => router.push({ pathname: '/nutrientes', params: { day: selected } })} /> : null}
                  {editable && plannedDays > 1 ? <MenuTile icon={{ ios: 'dumbbell', android: 'fitness_center', web: 'fitness_center' }} label="Dieta conforme o treino" detail="Mais carboidratos nos dias pesados" onPress={() => router.push('/carboidratos')} /> : null}
                </More>
              ) : null}
            </>
          );
        }}
      </WithSnapshot>
    </Screen>
  );
}
