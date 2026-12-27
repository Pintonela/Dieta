const KEY = 'orbe-aparencia';

export function readLook(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function keepLook(look: string) {
  localStorage.setItem(KEY, look);
}

/** A barra do navegador acompanha a cor escolhida, e não só a do celular. */
export function paintBrowser(background: string) {
  document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => meta.setAttribute('content', background));
}

/** A última falha, para o pedido de ajuda: recarregar a página não a perde. */
export function readTrouble(): string | null {
  try {
    return localStorage.getItem('orbe-falha');
  } catch {
    return null;
  }
}
export function writeTrouble(content: string) {
  try {
    localStorage.setItem('orbe-falha', content);
  } catch { /* Sem espaço: a falha só não vai junto. */ }
}

export function readGoal(): string | null {
  try {
    return localStorage.getItem('orbe-meta-passos');
  } catch {
    return null;
  }
}
export function writeGoal(content: string) {
  try {
    localStorage.setItem('orbe-meta-passos', content);
  } catch { /* Sem espaço, vale até fechar o app. */ }
}
