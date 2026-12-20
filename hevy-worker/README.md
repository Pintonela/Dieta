# Proxy privado da Hevy

Este Worker encaminha somente `GET /api/workouts` para o endpoint informado, `https://api.hevyapp.com/v1/workouts`, usando o header `api-key`. A documentação oficial da Hevy não pôde ser consultada durante esta implementação; portanto, autenticação upstream, limites oficiais, paginação e esquema de resposta continuam **não verificados**. Não foram feitas chamadas reais à Hevy. A normalização aceita somente um objeto com `workouts` como array e campos allowlist; uma resposta diferente falha de forma fechada com `502`. Os testes usam respostas simuladas.

O Worker limita `page` a 1–5 e `pageSize` a 1–20 (padrão 5), usa URL upstream fixa, rejeita redirects, aplica timeout e não retorna o corpo de erros upstream. Nenhum treino é persistido no Worker. Configure também uma regra de rate limiting para `/api/workouts` no Cloudflare.

O frontend solicita a primeira página com cinco treinos ao abrir, por ação manual e a cada 15 minutos. Deduplica por ID em memória e agrupa pela data local derivada do início do treino; o histórico retornado não é persistido. Em Progresso, os treinos sincronizados alimentam um indicador separado de consistência na janela móvel de 7 dias: 100 somente quando há sessões em pelo menos dois dias distintos; com menos evidência, a pontuação fica indisponível (descanso e histórico incompleto não viram zero). Duração, exercícios e séries são exibidos como observações, não como notas.

## Pontuação em Progresso

- **Nutrição:** usa somente o checklist alimentar explicitamente marcado na data local atual. As marcações antigas continuam no plano por dia da semana, mas não são reinterpretadas como consumo de hoje. A pontuação só é exibida quando o checklist do dia está completo e não há refeição sem composição classificável. É uma rubrica transparente do app, não o HEI-2020 nem uma medida clínica: até 50 pontos pela proporção entre frutas/hortaliças registradas e a referência geral de 400 g/dia da OMS; 50 pontos pela presença de feijões ou outras leguminosas, em linha com o Guia Alimentar para a População Brasileira. O cálculo cobre apenas itens do plano, não alimentos fora dele, e não mede sódio, açúcares, ultraprocessados ou adequação individual.
- **Exames:** exibidos apenas como contexto individual, com valores, unidades, referências extraídas e data de envio do laudo. Comparações numéricas só são mostradas para resultados com mesmo marcador e unidade; datas de envio podem diferir das datas de coleta. Não há pontuação ou interpretação diagnóstica.
- **Fontes:** [OMS — Healthy diet](https://www.who.int/news-room/fact-sheets/detail/healthy-diet), [OMS — Physical activity](https://www.who.int/news-room/fact-sheets/detail/physical-activity) e [Guia Alimentar para a População Brasileira](https://bvsms.saude.gov.br/bvs/publicacoes/guia_alimentar_populacao_brasileira_2ed.pdf).

## Configuração e deployment manual

1. `ALLOWED_ORIGIN` já está configurada como `https://pintonela.github.io`, a origem correta para `https://pintonela.github.io/Dieta/`. Não coloque o e-mail pessoal em `wrangler.toml`: ele será definido como Worker Secret. Não são necessários domínio próprio, Access Team domain nem AUD manual.
2. Crie o Worker e o hostname `workers.dev`:

   ```sh
   cd hevy-worker
   npx wrangler deploy
   ```

   Copie o URL de produção informado pelo Wrangler, no formato `https://dieta-hevy-proxy.<subdominio-da-conta>.workers.dev`. `workers_dev = true` habilita esse hostname. Até Cloudflare Access ser ativado, as requisições GET falham fechadas porque `ctx.access` não está disponível; a chave Hevy ainda não está configurada.
3. Antes de cadastrar qualquer secret, ative Cloudflare Access para o Worker: no dashboard, abra **Workers & Pages → dieta-hevy-proxy → Access → Protect this Worker behind Access**, selecione **All traffic** e configure uma política **Allow** somente para o e-mail do usuário. Aplique a política. Isso protege o hostname `workers.dev` de produção e os previews; o Worker usa `ctx.access.getIdentity()` e compara a identidade com a allowlist privada, sem validação JWT manual.
4. Somente depois do Worker existir e Access estar aplicado, cadastre a allowlist e a chave como secrets, diretamente nos prompts:

   ```sh
   npx wrangler secret put ALLOWED_EMAIL
   npx wrangler secret put HEVY_API_KEY
   ```

   Digite cada valor diretamente no prompt do Wrangler/Cloudflare; não os coloque no repositório, no HTML, em logs ou no chat. Sem o secret `ALLOWED_EMAIL`, o Worker nega a requisição, mesmo se Access autenticar.
5. Edite `HEVY_WORKER_URL` no HTML para o URL recebido, acrescentando `/api/workouts`, por exemplo `https://dieta-hevy-proxy.<subdominio-da-conta>.workers.dev/api/workouts`. Publique a página no GitHub Pages.

## CORS e cookies entre sites

O frontend faz somente um GET simples com `credentials: 'include'`; a origem CORS é exata e a resposta inclui `Access-Control-Allow-Credentials`. Assim, o GET normal não requer preflight. O link **Entrar no Access** abre o endpoint do Worker para autenticação inicial; depois do login, volte à página e atualize.

Esta integração usa `CF_Authorization` entre `pintonela.github.io` e `workers.dev`, que são sites distintos. Navegadores podem bloquear cookies de terceiros, especialmente em navegação privada; se isso ocorrer, permita cookies de terceiros para o hostname `workers.dev` nas configurações do navegador. Sem esse cookie, o fetch cross-origin pode falhar com erro CORS mesmo após o login. Requests que adicionem headers/métodos não simples também podem exigir configuração CORS de Access para OPTIONS, que não inclui cookies.

Referências oficiais Cloudflare: [Workers Access e `ctx.access`](https://developers.cloudflare.com/workers/configuration/cloudflare-access/) e [CORS com Access](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/cors/).

Nada foi implantado por esta implementação. A proteção só estará ativa depois de aplicar a política no dashboard e verificar o hostname protegido.

## Testes locais

Com Node.js, execute `npm test` neste diretório. Os testes simulam `ctx.access`, identidades permitidas/negadas, ausência do secret `ALLOWED_EMAIL` e respostas upstream; não precisam de dependências externas.
