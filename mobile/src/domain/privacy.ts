/** Termo de privacidade do teste. Mudou o sentido do texto? Suba TERMS_VERSION: todos leem e aceitam de novo. */
export const TERMS_VERSION = 7;
/** Para quem já aceitou a versão anterior. */
export const TERMS_NEWS = [
  'O Norbi é só para maiores de 18 anos. Agora pergunto a data de nascimento e confiro na hora. Ela não é guardada.',
  'Se você ligar o relógio, no Android, leio também o fôlego máximo (VO2) e os batimentos do dia inteiro, dos últimos 30 dias. Uso para mostrar o seu coração e a tensão do dia. Isso fica só no aparelho.',
  'Se você ligar os lembretes no iPhone ou no navegador, guardo os horários e o endereço de aviso do aparelho.',
  'Pergunto sobre a sua saúde (gravidez, transtorno alimentar, doença ou remédio) para saber quando a dieta precisa de um profissional.',
  'Guardo até 10 versões anteriores da sua dieta, das avaliações e do diário, para você poder desfazer um engano.',
  'No botão “Preciso de ajuda”, a sua mensagem chega a quem cuida do Norbi com o seu e-mail.',
];
export const DELETE_WORD = 'APAGAR';

export const TERMS: { title: string; text: string[] }[] = [
  { title: 'O que eu guardo', text: ['O que você registra: medidas, dieta, treinos, fotos de evolução, objetivo e anotações.', 'No diário do dia, guardo o que você responde sobre café, álcool e estresse. Responder é opcional.', 'Guardo também a sua resposta de saúde e até 10 versões anteriores da dieta, das avaliações e do diário. Ao apagar a conta, tudo isso sai junto.', 'Se você pedir ajuda, guardo a sua mensagem, o seu e-mail, a versão do app, o tipo de aparelho e, se uma tela falhou, qual foi, até resolver.', 'Serve só para o Norbi funcionar para você. Não vendo os seus dados e não mostro propaganda.'] },
  { title: 'Quem pode ver', text: ['As outras pessoas do teste não veem nada seu.', 'Quem cuida do Norbi administra o servidor e, por isso, tem acesso técnico a ele.'] },
  { title: 'Para onde vai', text: [
    'Os dados ficam na Cloudflare, uma empresa que guarda dados em servidores de vários países.',
    'A inteligência artificial também roda lá. Ela recebe só o que o pedido precisa. Para montar a dieta, por exemplo, vão peso, altura, idade, medidas e restrições. A foto do prato vai para ser lida, e eu não a guardo.',
    'Para buscar estudos, o PubMed recebe só o tema. No código de barras, o Open Food Facts recebe só o número. As animações dos exercícios vêm do GitHub, e as atualizações do app Android, da Cloudflare.',
    'Se você ligar os lembretes no iPhone ou no navegador, guardo os dias, os horários, o fuso e o endereço de aviso do aparelho. O sinal passa pela empresa do aparelho ou do navegador: Apple, Google, Mozilla ou Microsoft. Ele vai sem dizer do que é o aviso. Desligar os lembretes apaga tudo isso.',
    'Se você ligar o relógio, no app Android, eu leio os últimos 30 dias. São os passos, o sono, o gasto e os batimentos do dia e da noite. Leio também a respiração, o oxigênio, a temperatura da pele e o fôlego máximo (VO2). Leio só no aparelho: nada disso vai para a nuvem.',
  ] },
  { title: 'O que você pode fazer', text: ['Baixar uma cópia ou apagar a conta quando quiser, em Mais, Conta e dados, Privacidade.', 'Para retirar a sua autorização, apague a conta: sem esses dados, o Norbi não funciona.', 'Dúvidas? Toque em “Preciso de ajuda”, em Mais, ou responda ao e-mail do convite.'] },
  { title: 'O que eu não sou', text: ['Eu ajudo, mas não substituo médico, nutricionista ou treinador. Esta é uma versão de teste e pode falhar.'] },
];

export type Consent = { version: number | null; acceptedAt: string | null };

export function parseConsent(body: string): Consent {
  const raw = JSON.parse(body) as Partial<Consent> | null;
  if (typeof raw !== 'object' || raw === null || !('version' in raw)) throw new Error('Resposta inválida.');
  return { version: typeof raw.version === 'number' ? raw.version : null, acceptedAt: typeof raw.acceptedAt === 'string' ? raw.acceptedAt : null };
}
export const ADULT_AGE = 18;
/** Barras entram sozinhas enquanto a pessoa digita. */
export const typeDate = (typed: string) => typed.replace(/\D/g, '').slice(0, 8).replace(/^(\d{2})(\d)/, '$1/$2').replace(/^(\d{2}\/\d{2})(\d)/, '$1/$2');
/** Idade pela data de nascimento; `null` quando a data não existe ou não faz sentido. A data não é guardada nem enviada. */
export function ageFrom(typed: string, now = new Date()): number | null {
  const [, day, month, year] = (/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(typed.trim()) ?? []).map(Number);
  const born = new Date(year, month - 1, day);
  if (!year || born.getFullYear() !== year || born.getMonth() !== month - 1 || born.getDate() !== day) return null;
  const age = now.getFullYear() - year - (now.getMonth() < month - 1 || (now.getMonth() === month - 1 && now.getDate() < day) ? 1 : 0);
  return born <= now && age <= 110 ? age : null;
}

export const isAccepted = ({ version }: Consent) => version !== null && version >= TERMS_VERSION;

/** Telas que abrem antes do aceite: ler o termo, baixar, apagar, entrar e sair. */
const FREE = new Set(['/consentimento', '/privacidade', '/conectar', '/conta', '/bem-vindo', '/como-usar', '/instalar', '/atualizar']);
/** Conta nova vê a apresentação primeiro e aceita logo antes da primeira avaliação. */
export const asksConsent = (path: string, blank: boolean) => !FREE.has(path) && !(blank && path === '/');

/** Lista de fotos dentro da cópia vinda do servidor. */
export function photoIds(body: string): string[] {
  const raw = JSON.parse(body) as { data?: { evolution_photos?: { photo_id?: unknown }[] } };
  if (!raw?.data) throw new Error('Resposta inválida.');
  return (raw.data.evolution_photos ?? []).flatMap(({ photo_id: id }) => (typeof id === 'string' ? [id] : []));
}

/** Junta a cópia da nuvem, o que só existe no aparelho e as imagens. Em partes, porque as fotos podem ser muitas. */
export function copyParts(cloud: string, device: Record<string, string | null>, images: { id: string; image: string }[]): string[] {
  const own = Object.fromEntries(Object.entries(device).flatMap(([name, content]) => {
    if (!content) return [];
    try {
      return [[name, JSON.parse(content) as unknown]];
    } catch {
      return [[name, content]];
    }
  }));
  return ['{"nuvem":', cloud, ',"aparelho":', JSON.stringify(own), ',"fotos":[', ...images.map((photo, index) => (index ? ',' : '') + JSON.stringify(photo)), ']}'];
}
