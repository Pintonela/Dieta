import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { Alert, Button, Card, ConfirmButton, formatNumber, LinkButton, MacroRow, Muted, Row, Screen, styles, SyncStatus, WithSnapshot } from '@/components/ui';
import { WeekBars } from '@/components/week-bars';
import { useOrbe } from '@/data/orbe-provider';
import { hasUnknownFood, hasUnknownMacros, isFreeMeal, isUnknownFood } from '@/domain/free-meal';
import { dayIdOf, DAYS, plannedForDay, sumMacros, type DayId } from '@/domain/orbe-state';
import { lowDietWarning } from '@/domain/projection';
import { canEditQuantity } from '@/domain/quantity';
import { canSwap } from '@/domain/swaps';

export default function PlanScreen() {
  const today = dayIdOf(new Date());
  const [selected, setSelected] = useState<DayId>(today);
  const { revertDay } = useOrbe();
  const [error, setError] = useState<string | null>(null);
  return (
    <Screen title="Planejar" subtitle="Sua semana de alimentação">
      <WithSnapshot>
        {(snapshot) => {
          const values: Partial<Record<DayId, number>> = {};
          for (const { id } of DAYS) {
            if (snapshot.mealsByDay[id]?.length) values[id] = plannedForDay(snapshot, id).kcal;
          }
          const totals = Object.values(values);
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
                {totals.length ? (
                  <View>
                    <Text style={styles.big}>{formatNumber(totals.reduce((sum, value) => sum + value, 0) / totals.length)} <Text style={styles.unit}>kcal por dia</Text></Text>
                    <Muted>Média de {totals.length} {totals.length === 1 ? 'dia planejado' : 'dias planejados'}</Muted>
                  </View>
                ) : null}
                {DAYS.some(({ id }) => hasUnknownFood(snapshot.mealsByDay[id])) ? <Muted>Refeições livres sem calorias informadas ficam fora destas somas.</Muted> : null}
                <WeekBars values={values} selected={selected} today={today} onSelect={(day) => { setSelected(day); setError(null); }} />
                <Alert>{lowDietWarning(snapshot)}</Alert>
                {totals.length ? <Row label="Lista de compras" detail="O que a semana pede, por seção" value="" onPress={() => router.push('/compras')} /> : null}
                {editable && totals.length > 1 ? <Row label="Dieta conforme o treino" detail="Mais carboidratos nos dias pesados" value="" onPress={() => router.push('/carboidratos')} /> : null}
              </Card>
              <Card title={DAYS.find((day) => day.id === selected)?.name}>
                {meals.length ? (
                  <>
                    <Text style={styles.big}>{formatNumber(macros.kcal)} <Text style={styles.unit}>kcal</Text></Text>
                    <MacroRow macros={macros} />
                    {hasUnknownMacros(meals) ? <Muted>Proteína, carboidratos e gorduras da refeição livre não entram nesta conta.</Muted> : null}
                    {saved?.kcal ? <Muted>Meta salva para este dia: {formatNumber(saved.kcal)} kcal.</Muted> : null}
                    {editable ? <Button label="Ajustar para minha meta" onPress={() => router.push({ pathname: '/ajustar', params: { day: selected } })} /> : null}
                    <Row label="Todos os nutrientes" detail="Fibras, vitaminas e minerais" value="" onPress={() => router.push({ pathname: '/nutrientes', params: { day: selected } })} />
                  </>
                ) : <Muted>Não há dieta planejada para este dia.</Muted>}
                {editable ? <Row label="Copiar e modelos" detail="Repetir este dia ou usar uma dieta salva" value="" onPress={() => router.push({ pathname: '/modelos', params: { day: selected } })} /> : null}
                {editable ? <Row label="ORBE Nutri" detail="Dieta nova, perguntas e estudos" value="" onPress={() => router.push('/nutri')} /> : null}
                {editable && snapshot.plan?.revertible.includes(selected) ? (
                  <ConfirmButton key={selected} label="Voltar à dieta anterior" explanation="O dia volta a ser como era antes da última mudança de dieta. A versão de agora não fica guardada." confirm="Voltar à anterior" onConfirm={undo} />
                ) : null}
                <Alert>{error}</Alert>
                {editable ? <SyncStatus /> : null}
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
                        hint="Muda a quantidade ou troca o alimento"
                        onPress={editable && (canEditQuantity(item) || canSwap(item)) ? () => router.push({ pathname: '/editar', params: { day: selected, mealId: meal.id, index } }) : undefined}
                      />
                    ))}
                    {editable && !isFreeMeal(meal) && meal.items.some(canEditQuantity) ? <Button label="Editar refeição" onPress={() => router.push({ pathname: '/refeicao', params: { day: selected, mealId: meal.id } })} /> : null}
                    {editable && meal.items.length ? <LinkButton label={isFreeMeal(meal) ? 'Mudar refeição livre' : 'Tornar refeição livre'} onPress={() => router.push({ pathname: '/livre', params: { day: selected, mealId: meal.id } })} /> : null}
                  </Card>
              ))}
              {editable ? null : <Muted>Para mudar a dieta, busque os dados da nuvem em Mais.</Muted>}
            </>
          );
        }}
      </WithSnapshot>
    </Screen>
  );
}
