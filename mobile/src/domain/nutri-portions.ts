/** Quantidades do rascunho: aproxima calorias, macros e divisão entre refeições sem sair dos limites de cada porção. */
export type Portion = {
  meal: string; key: string; min: number; usual: number; max: number;
  /** Menor passo que faz sentido na cozinha: um pão, 5 g de arroz, 1 g de azeite. */
  step: number;
  per100: { kcal: number; p: number; c: number; g: number };
};

/** Mínimos quadrados com limites, um alimento por vez. O problema é convexo: a ordem não muda o resultado. */
export function solvePortions(portions: Portion[], targets: { kcal: number; protein: number; fat: number }, shares: Record<string, number>, /** Quanto proteína e gordura pesam a mais quando a pessoa escolheu as porcentagens. */ focus = 1) {
  const energy = ({ per100: { p, c, g } }: Portion) => (p * 4 + c * 4 + g * 9) / 100;
  const goals = [
    { weight: 30, target: targets.kcal, scale: targets.kcal, of: energy },
    { weight: 4 * focus, target: targets.protein, scale: targets.protein, of: (item: Portion) => item.per100.p / 100 },
    { weight: 3 * focus, target: targets.fat, scale: targets.fat, of: (item: Portion) => item.per100.g / 100 },
    ...Object.entries(shares).map(([meal, share]) => ({ weight: 10, target: targets.kcal * share, scale: targets.kcal, of: (item: Portion) => (item.meal === meal ? energy(item) : 0) })),
  ];
  const rows = goals.map(({ weight, target, scale, of }) => ({ weight, target: target / scale, factors: portions.map((item) => of(item) / scale) }));
  const grams = portions.map(({ usual, min, max }) => Math.min(max, Math.max(min, usual)));
  const locked = portions.map(() => false);

  const relax = () => {
    const sums = rows.map(({ factors }) => factors.reduce((sum, factor, index) => sum + factor * grams[index], 0));
    for (let pass = 0; pass < 400; pass++) {
      let moved = 0;
      portions.forEach(({ usual, min, max }, index) => {
        if (locked[index]) return;
        // Puxa de leve para a porção habitual: sem isso, um alimento só levaria toda a diferença.
        let slope = (0.01 * (grams[index] - usual)) / usual ** 2;
        let curve = 0.01 / usual ** 2;
        rows.forEach(({ weight, target, factors }, row) => {
          slope += weight * factors[index] * (sums[row] - target);
          curve += weight * factors[index] ** 2;
        });
        const next = Math.min(max, Math.max(min, grams[index] - slope / curve));
        rows.forEach(({ factors }, row) => { sums[row] += factors[index] * (next - grams[index]); });
        moved = Math.max(moved, Math.abs(next - grams[index]));
        grams[index] = next;
      });
      if (moved < 0.01) break;
    }
  };

  // Primeiro os passos grandes: o que eles arredondam é compensado pelos alimentos que ainda podem variar.
  for (const step of [...new Set(portions.map((item) => item.step))].sort((a, b) => b - a)) {
    relax();
    portions.forEach((item, index) => {
      if (item.step !== step) return;
      grams[index] = Math.min(item.max, Math.max(item.min, Math.round(grams[index] / step) * step));
      locked[index] = true;
    });
  }
  return portions.map((item, index) => ({ meal: item.meal, key: item.key, grams: grams[index] }));
}
