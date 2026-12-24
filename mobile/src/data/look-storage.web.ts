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
