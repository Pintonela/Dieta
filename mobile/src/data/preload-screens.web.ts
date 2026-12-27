/** No navegador, cada tela é um arquivo à parte. As do dia a dia são baixadas depois da abertura, para abrirem mesmo se o sinal cair. */
export async function preloadScreens() {
  // Uma de cada vez, para não disputar a internet com os dados da pessoa.
  for (const load of [
    () => import('@/app/treino'), () => import('@/app/exercicios'), () => import('@/app/comi'), () => import('@/app/refeicao'),
    () => import('@/app/editar'), () => import('@/app/avaliar'), () => import('@/app/rotinas'),
  ]) await load().catch(() => {});
}
