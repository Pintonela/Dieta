# Proxy privado da Hevy

A rota `GET /api/workouts` encaminha para o endpoint informado, `https://api.hevyapp.com/v1/workouts`, usando o header `api-key`. Os campos seguem a documentação oficial (`https://developers.hevy.com/docs`, consultada em 23/12/2026), que limita `pageSize` a 10. Cada exercício traz `sets` (quantidade) e `setDetails` (tipo, carga em kg, repetições, distância, duração e RPE de cada série); valor ausente ou fora da faixa vira `null`, e anotações não são repassadas. A normalização aceita somente um objeto com `workouts` como array e campos allowlist; uma resposta diferente falha de forma fechada com `502`. Os testes usam respostas simuladas.

O Worker limita `page` a 1–5 e `pageSize` a 1–20 (padrão 5), usa URL upstream fixa, rejeita redirects, aplica timeout e não retorna o corpo de erros upstream. Esta rota não guarda treinos; o histórico guardado está em "Histórico, exercícios e rotinas". Configure também uma regra de rate limiting para `/api/workouts` no Cloudflare.

O mesmo Worker sincroniza o estado do app em `GET /api/state` e `PUT /api/state`, usando o binding D1 `DB` definido em `wrangler.toml` para `dieta-app-data`. O proprietário é derivado no servidor do e-mail autenticado pelo Cloudflare Access (SHA-256); o cliente não pode escolher nem enviar um `owner_id`. A allowlist privada `ALLOWED_EMAIL` continua obrigatória. O endpoint valida JSON e versão, limita o payload a 1.800.000 bytes e responde `409` com a cópia atual quando há gravações concorrentes. A tabela `app_state` já foi criada no D1 informado; não reaplique nem altere essa migration.

O navegador salva primeiro no `localStorage` e sincroniza depois. Ao encontrar versões locais e remotas diferentes, o app pausa a sincronização até a pessoa escolher explicitamente qual cópia manter. O backup inclui todo o estado do app, inclusive fotos e exames. Erros de rede ou autenticação não impedem o uso local.

O frontend solicita a primeira página com cinco treinos ao abrir, por ação manual e a cada 15 minutos. Deduplica por ID em memória e agrupa pela data local derivada do início do treino; o histórico retornado não é persistido. Em Progresso, os treinos sincronizados alimentam um indicador separado de consistência na janela móvel de 7 dias: 100 somente quando há sessões em pelo menos dois dias distintos; com menos evidência, a pontuação fica indisponível (descanso e histórico incompleto não viram zero). Duração, exercícios e séries são exibidos como observações, não como notas.

## Pontuação em Progresso

- **Nutrição:** usa somente o checklist alimentar explicitamente marcado na data local atual. As marcações antigas continuam no plano por dia da semana, mas não são reinterpretadas como consumo de hoje. A pontuação só é exibida quando o checklist do dia está completo e não há refeição sem composição classificável. É uma rubrica transparente do app, não o HEI-2020 nem uma medida clínica: até 50 pontos pela proporção entre frutas/hortaliças registradas e a referência geral de 400 g/dia da OMS; 50 pontos pela presença de feijões ou outras leguminosas, em linha com o Guia Alimentar para a População Brasileira. O cálculo cobre apenas itens do plano, não alimentos fora dele, e não mede sódio, açúcares, ultraprocessados ou adequação individual.
- **Exames:** exibidos apenas como contexto individual, com valores, unidades, referências extraídas e data de envio do laudo. Comparações numéricas só são mostradas para resultados com mesmo marcador e unidade; datas de envio podem diferir das datas de coleta. Não há pontuação ou interpretação diagnóstica.
- **Fontes:** [OMS — Healthy diet](https://www.who.int/news-room/fact-sheets/detail/healthy-diet), [OMS — Physical activity](https://www.who.int/news-room/fact-sheets/detail/physical-activity) e [Guia Alimentar para a População Brasileira](https://bvsms.saude.gov.br/bvs/publicacoes/guia_alimentar_populacao_brasileira_2ed.pdf).

## Configuração e deployment manual

1. `ALLOWED_ORIGIN` já está configurada como `https://pintonela.github.io`, a origem correta para `https://pintonela.github.io/Dieta/`. Não coloque o e-mail pessoal em `wrangler.toml`: ele será definido como Worker Secret. Não são necessários domínio próprio, Access Team domain nem AUD manual.
2. Crie ou atualize o Worker e o hostname `workers.dev`. A configuração em `wrangler.toml` já vincula o D1 existente; ela não cria nem modifica a tabela:

   ```sh
   cd hevy-worker
   npx wrangler deploy
   ```

   Copie o URL de produção informado pelo Wrangler, no formato `https://dieta-hevy-proxy.<subdominio-da-conta>.workers.dev`. `workers_dev = true` habilita esse hostname. Até Cloudflare Access ser ativado, as requisições protegidas falham fechadas porque `ctx.access` não está disponível; a chave Hevy ainda não está configurada.
3. Antes de cadastrar qualquer secret, ative Cloudflare Access para o Worker: no dashboard, abra **Workers & Pages → dieta-hevy-proxy → Access → Protect this Worker behind Access**, selecione **All traffic** e configure uma política **Allow** somente para o e-mail do usuário. Aplique a política. Isso protege o hostname `workers.dev` de produção e os previews; o Worker usa `ctx.access.getIdentity()` e compara a identidade com a allowlist privada, sem validação JWT manual.
4. Somente depois do Worker existir e Access estar aplicado, cadastre a allowlist e a chave como secrets, diretamente nos prompts:

   ```sh
   npx wrangler secret put ALLOWED_EMAIL
   npx wrangler secret put HEVY_API_KEY
   ```

   Digite cada valor diretamente no prompt do Wrangler/Cloudflare; não os coloque no repositório, no HTML, em logs ou no chat. Sem o secret `ALLOWED_EMAIL`, o Worker nega a requisição, mesmo se Access autenticar.
5. Edite `HEVY_WORKER_URL` no HTML para o URL recebido, acrescentando `/api/workouts`, por exemplo `https://dieta-hevy-proxy.<subdominio-da-conta>.workers.dev/api/workouts`. Publique a página no GitHub Pages.

## CORS e cookies entre sites

O frontend usa `credentials: 'include'`; a origem CORS é exata e a resposta inclui `Access-Control-Allow-Credentials`. GET não requer preflight; PUT usa JSON e precisa de OPTIONS. Configure o CORS de Cloudflare Access para permitir a origem `https://pintonela.github.io`, credenciais e preflight para o Worker. O link **Entrar no Access** abre o endpoint do Worker para autenticação inicial; depois do login, volte à página e atualize.

Esta integração usa `CF_Authorization` entre `pintonela.github.io` e `workers.dev`, que são sites distintos. Navegadores podem bloquear cookies de terceiros, especialmente em navegação privada; se isso ocorrer, permita cookies de terceiros para o hostname `workers.dev` nas configurações do navegador. Sem esse cookie, o fetch cross-origin pode falhar com erro CORS mesmo após o login. Requests que adicionem headers/métodos não simples também podem exigir configuração CORS de Access para OPTIONS, que não inclui cookies.

Referências oficiais Cloudflare: [Workers Access e `ctx.access`](https://developers.cloudflare.com/workers/configuration/cloudflare-access/) e [CORS com Access](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/cors/).

Nada foi implantado por esta implementação. A proteção só estará ativa depois de aplicar a política no dashboard e verificar o hostname protegido.

## Testes locais

Com Node.js, execute `npm test` neste diretório. Os testes simulam `ctx.access`, identidades permitidas/negadas, ausência do secret `ALLOWED_EMAIL` e respostas upstream; não precisam de dependências externas.


## Biblioteca de conhecimento do ORBE Nutri via Google Drive

A integração usa o **Authorization Code Model** do Google Identity Services em popup. O navegador recebe um código de uso único e o envia ao Worker; o Worker troca esse código por um token usando o Client Secret guardado como secret do Cloudflare. O token de acesso fica apenas em memória no navegador durante a sessão e é enviado ao Worker nas chamadas de Drive. O Worker não persiste nem registra tokens. O acesso continua protegido por Cloudflare Access e pela allowlist privada `ALLOWED_EMAIL`.

### Preparação única

1. No Google Cloud Console, crie ou selecione um projeto e habilite **Google Drive API**.
2. Configure a tela de consentimento OAuth. Para uso individual, mantenha o app em modo de teste e adicione a conta Google proprietária como usuário de teste.
3. Crie uma credencial **OAuth client ID → Web application**. Em **Authorized JavaScript origins**, adicione exatamente `https://pintonela.github.io`. O fluxo popup não exige redirect URI.
4. Copie o Client ID para `GOOGLE_CLIENT_ID` em `hevy-worker/wrangler.toml`. O Client ID é público.
5. Cadastre o Client Secret diretamente como secret do Worker, sem colocá-lo no GitHub, HTML ou chat:
   ```sh
   cd hevy-worker
   npx wrangler secret put GOOGLE_CLIENT_SECRET
   ```
   Cole o Client Secret somente no prompt local do Wrangler.
6. A migration `0002_orbe_nutri_library.sql` já cria as tabelas necessárias; aplique-a no D1 remoto apenas se ainda não foi aplicada:
   ```sh
   npx wrangler d1 execute dieta-app-data --remote --file=migrations/0002_orbe_nutri_library.sql
   ```
   Não reaplique migrations anteriores nem altere a tabela `app_state`.
7. No CORS da aplicação Cloudflare Access, permita a origem `https://pintonela.github.io`, credenciais, métodos `GET`, `POST`, `PUT`, `OPTIONS` e headers `Content-Type`, `Authorization` e `X-Requested-With`. Faça deploy do Worker com `npx wrangler deploy`. Mantenha Cloudflare Access protegendo todo o Worker e a allowlist de e-mail já existente.
8. No ORBE, abra **Mais → Biblioteca ORBE Nutri**, conecte o Google e informe o link ou ID da pasta do Drive.

### Como a importação funciona

- A pasta do Drive precisa estar acessível à conta Google que autorizar a conexão.
- A integração lista apenas PDFs diretamente dentro da pasta selecionada; não percorre subpastas.
- PDFs de até 25 MB e 1.000 páginas por arquivo são aceitos. O navegador extrai o texto com PDF.js e envia trechos ao D1; o PDF original permanece no Drive.
- Documentos sem camada de texto (PDFs digitalizados) não são indexados nesta primeira versão; OCR é uma etapa posterior.
- O token de acesso é mantido apenas em memória e expira; após recarregar a página ou expirar o token, conecte novamente o Google. Não há refresh token persistido.
- O índice guarda nome, ID do arquivo no Drive, data de modificação e trechos de texto. Não guarda tokens OAuth nem uma cópia binária do PDF.
- A busca da biblioteca retorna trechos e o nome do documento. Ela é uma base de recuperação; a integração do agente conversacional ORBE Nutri é uma etapa separada.
- A sincronização é iniciada manualmente pelo usuário. Arquivos novos ou modificados são reprocessados; a remoção no Drive não apaga automaticamente o índice local.

### Rotas

- `GET /api/drive/config`: Client ID público para inicializar OAuth.
- `POST /api/drive/oauth/exchange`: troca o código OAuth no Worker; exige o header anti-CSRF `X-Requested-With: XmlHttpRequest`.
- `GET /api/drive/files?folderId=...`: lista PDFs da pasta autorizada.
- `GET /api/drive/file/:id`: valida e transmite um PDF da conta autorizada.
- `GET /api/drive/indexed`: lista documentos já indexados para o proprietário autenticado.
- `POST /api/drive/index`: grava lotes de trechos no D1.
- `GET /api/drive/search?q=...`: pesquisa trechos indexados.

Todas as rotas exigem a identidade permitida pelo Cloudflare Access. As chamadas à API do Drive exigem um token OAuth válido com escopo somente leitura. As respostas são privadas e usam `Cache-Control: no-store`.

## Histórico, exercícios e rotinas (`/api/training/*`)

Usadas pelo app do celular. Mesma proteção de `PUT /api/state`: Access, `ALLOWED_EMAIL` e origem exata; todo `POST` sem `Origin` é recusado. A chave do Hevy nunca sai do Worker. Tudo foi testado só com Hevy simulado.

Antes do uso, aplique uma vez a migração, que só cria tabelas novas:

```sh
cd hevy-worker
npx wrangler d1 execute dieta-app-data --remote --file=migrations/0003_training_history.sql
npx wrangler d1 execute dieta-app-data --remote --file=migrations/0004_orbe_nutri_brain.sql
npx wrangler d1 execute dieta-app-data --remote --file=migrations/0005_training_saved.sql
npx wrangler d1 execute dieta-app-data --remote --file=migrations/0006_evolution_photos.sql
```

Sem ela, as rotas que dependem do banco respondem `503`, o app volta a usar `/api/workouts` e o resto do Worker não muda.

- `POST sync`: importa até 2 páginas de 10 treinos por chamada e guarda onde parou; o app repete até `done`. Depois do histórico inteiro, lê só `/v1/workouts/events`, com um dia de folga. Se o Hevy tiver mais treinos que o banco, refaz a importação, no máximo uma vez por dia. Treino excluído no Hevy fica no banco, escondido, com `deleted_at`.
- `GET workouts?limit&before`: histórico guardado, do mais novo para o mais antigo. `GET exercises` e `GET exercise?id`: exercícios já feitos e as séries de cada vez.
- `POST catalog/sync` e `GET catalog`: cópia do catálogo do Hevy, relida depois de 7 dias, ao criar um exercício ou com `?force=1`.
- `POST catalog/create`: cria exercício personalizado. O pedido é anotado antes do envio e nunca é reenviado sozinho; se a resposta se perde, a próxima leitura do catálogo diz se ele existe.
- `POST saved/sync`: rotinas e treinos montados no app (`training_saved`, migração 0005). Recebe o que mudou no aparelho e devolve só o que falta nele; entre duas versões vale a mais nova, e apagado vira um registro sem conteúdo. Sem a tabela, responde 503 e o app guarda só no aparelho.
- `POST workout/save`: guarda no D1 um treino feito no app (origem `norbi`), com qualquer exercício e sem passar pelo Hevy. O id vem do início do treino, então repetir o envio não duplica. Usa a tabela da migração 0003; não precisa de migração nova.
- `POST workout/delete`: esconde um treino guardado pelo app. Não vale para os que vieram do Hevy.
- As leituras (`workouts`, `exercises`, `exercise`) juntam as duas origens; `sync.stored` conta só o Hevy e `sync.own`, os do app.
- `POST workout/create`: o app novo não usa mais; fica até sair a versão antiga. Grava um treino feito no app. Antes, procura entre os 10 mais recentes um com o mesmo início e, se achar, não envia de novo. Não usa o banco.
- `GET routines?page` e `GET routine?id`: direto do Hevy.
- `POST routine/replace`: relê a rotina, recusa se ela mudou e grava com `PUT` tudo o que a API aceita, trocando só o exercício. Dado que o `PUT` não aceita aparece em `losses` e exige confirmação.

Os testes que usam banco precisam do SQLite do Node (22.13 ou mais novo) e são pulados em versões antigas.

## Fotos de evolução

Tabela `evolution_photos` (migração 0006), uma linha por foto e por conta. Rotas: `GET /api/photos` (lista, sem imagens), `GET /api/photos/item?id=`, `POST /api/photos/save` (JPEG até cerca de 300 KB, 4 por data) e `POST /api/photos/delete`. A conta vem da sessão. As fotos antigas do site, dentro do estado, aparecem só para leitura.

## Contas, versão do navegador e novidades de 24/12/2026

- `ALLOWED_TESTERS` (secret, opcional): e-mails separados por vírgula ou espaço, até 20. Com mais de 20, só o dono entra. Os mesmos e-mails precisam estar na política do Access.
- Migration `0007_training_items.sql`: rotinas, treinos montados e exercícios próprios. Copia o que havia em `training_saved` e não apaga nada.
- `POST /api/nutri/plate`: `{ image, foods }`, com JPEG em base64. Devolve o que a IA viu; não guarda a foto e usa o mesmo limite diário de `/api/nutri/ai`.
- `[assets]`: o Worker entrega o app de `mobile/dist-web`. Rode `npm run web:publicar --prefix mobile` antes de um deploy manual, senão ele falha por falta da pasta. `/api/*` e `/app` passam sempre pelo código.

## Privacidade

Tabela `privacy_consents` (migração `0008_privacy_consents.sql`, só cria a tabela). Rotas, com a mesma proteção das fotos:

- `GET /api/privacy` e `POST /api/privacy/accept`: versão do termo aceita pela conta e a data do primeiro aceite.
- `GET /api/privacy/export`: tudo da conta, sem o código interno dela. O texto dos PDFs não vai, e o app busca as fotos uma a uma.
- `POST /api/privacy/delete` com `{ "confirm": "APAGAR" }`: apaga a conta de todas as tabelas em um lote só. Ou sai tudo, ou não sai nada.

Tabela nova com `owner_id` precisa entrar em `TABLES`, em `src/privacy.js`: um teste confere. Sem a migração, as rotas respondem 503 e o app segue sem pedir o aceite.

## Versões anteriores e ajuda

Tabelas `state_history` e `help_messages` (migração `0009_history_help.sql`, só cria tabelas). Sem a migração, salvar continua funcionando e estas rotas respondem 503.

- `GET /api/state/history` e `POST /api/state/restore` com `{ version, current }`: até 10 versões por conta, uma por dia. Voltar guarda também a versão atual.
- `POST /api/help` com `{ message, context }`: qualquer pessoa da lista, até 5 por dia. `GET /api/help` e `POST /api/help/done`: só o dono.
