/** Os arquivos do app têm um código no nome, que muda a cada publicação. A ordem na página não importa. */
export function filesOf(html: string): string[] {
  return [...new Set(html.match(/\/_expo\/static\/js\/web\/[\w.-]+\.js/g) ?? [])].sort();
}

/** `null` quando não dá para saber: nunca avisa de versão nova sem ter certeza. */
export function hasNewVersion(running: string, published: string): boolean | null {
  const [now, next] = [filesOf(running), filesOf(published)];
  // Pedaços abertos depois não estão na página publicada: basta a página trazer algo que não está em uso.
  return now.length && next.length ? next.some((file) => !now.includes(file)) : null;
}
