let frame: HTMLIFrameElement | null = null;

/** Na web, abre a impressão do navegador, onde dá para escolher "Salvar como PDF". */
export function exportReport(html: string) {
  return new Promise<void>((resolve, reject) => {
    frame?.remove();
    const next = document.createElement('iframe');
    frame = next;
    next.setAttribute('aria-hidden', 'true');
    next.tabIndex = -1;
    // Sem scripts: o relatório é só texto e desenho.
    next.setAttribute('sandbox', 'allow-same-origin allow-modals');
    next.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
    next.onload = () => {
      try {
        next.contentWindow!.focus();
        next.contentWindow!.print();
        resolve();
      } catch {
        reject(new Error('Não foi possível abrir a impressão do navegador.'));
      }
    };
    next.srcdoc = html;
    document.body.appendChild(next);
  });
}
