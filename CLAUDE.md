# ORBE Saúde (repositório `Dieta`)

App pessoal de nutrição, treino e evolução corporal. Trabalhe em **português brasileiro**, em etapas pequenas, com instruções explícitas de onde clicar e qual comando rodar.

## Regras de trabalho

- Não fazer commit, push, PR, merge, deploy nem exclusão de recursos sem autorização explícita.
- Nunca pedir, exibir ou gravar tokens, senhas, `.pem` ou secrets. **O repositório é público**: nada de dados pessoais ou de saúde aqui.
- Antes de editar, conferir branch, working tree e diff. Não sobrescrever trabalho local.
- Separar o que foi testado automaticamente do que foi validado à mão. Não declarar integração pronta sem teste em aparelho real.
- Não fazer upgrades em massa nem `npm audit fix --force`.
- Push na `main` que toque `hevy-worker/**` ou `mobile/**` faz **deploy automático em produção**. A `main` também alimenta o GitHub Pages.

## Comandos

```sh
node --test test/*.test.mjs        # app
npm test --prefix hevy-worker      # Worker
npm test --prefix mobile           # app Expo (também: npm run typecheck e npm run lint)
npm run teste --prefix mobile      # app na web com nuvem simulada (jeito padrão de testar)
npm start --prefix mobile          # QR code para o Expo Go
npm run web:publicar --prefix mobile  # versão do navegador, em mobile/dist-web
```

A `main` não tem `package.json` na raiz nem etapa de build. Para abrir o app, sirva a pasta por HTTP (módulos ES não abrem via `file://`). Localmente o Worker recusa a origem: CORS só aceita `https://pintonela.github.io`.

## Estrutura

| Arquivo | Papel |
|---|---|
| `dieta_evolu_o_recomposi_o_corporal.html` | App inteiro: UI, estado, sincronização e base de alimentos (~5.100 linhas) |
| `nutrition-engine.js` | Motor nutricional e ajuste de macros |
| `body-assessment-engine.mjs` | Composição corporal (Navy, Army, dobras) e gasto energético |
| `scoring.mjs` | Pontuação de nutrição e treino |
| `orbe-nutri-ai-core.mjs` | Lógica da IA: prompts, busca e validação do rascunho de dieta |
| `orbe-nutri-ai.js` | Interface da IA; Qwen 2.5 local no navegador via Transformers.js |
| `orbe-nutri-drive.js` | Biblioteca de PDFs do Google Drive |
| `sw.js`, `orbe-mobile.*`, `manifest*` | PWA. Ao mudar assets, subir a versão de `CACHE_NAME` |
| `mobile/` | App React Native (Expo SDK 58). Ler `mobile/AGENTS.md` antes de editar |
| `hevy-worker/` | Cloudflare Worker + D1: `/api/workouts`, `/api/state`, `/api/drive/*` |

- Estado em `localStorage`, chave `dieta_evolucao_adensamento_v2`; depois sincroniza com o D1 usando versão otimista (`409` = conflito, o usuário escolhe a cópia).
- Autenticação: Cloudflare Access + secrets `ALLOWED_EMAIL` (dono) e `ALLOWED_TESTERS` (testadores). Cada conta só acessa os próprios dados. Secrets só no Worker. Detalhes em `hevy-worker/README.md`.
- Vários testes verificam trechos de texto do HTML; mudar marcação pode quebrá-los.

## Regras de produto

- Dieta nova usa a avaliação física **mais recente salva** e mostra a data dela. A avaliação `m-init` é fictícia e nunca conta.
- Não inventar dado ausente nem completar com avaliação antiga. Ausente é diferente de zero.
- Nenhum campo ou método de avaliação corporal é obrigatório.
- Preservar histórico e origem dos dados.
- IA com custo mínimo: regras e código primeiro, modelo só quando agrega.

## App mobile: decisão de 23/12/2026

O app será feito em **React Native com Expo SDK 58**, testado pelo **Expo Go** no Android. Isso **substitui** o caminho Android Studio + Capacitor.

- Em 23/12/2026: `expo` 58.1.5, React Native 0.88.2, Expo Go 58.0.7 na Play Store (compatível). O SDK 59 está em beta: não usar `expo@next`. Conferir de novo antes de atualizar, pois o Expo Go da loja abre só um SDK.
- **Limite do Expo Go:** não carrega módulos nativos de terceiros, como Samsung Health Data SDK e Health Connect. Essa parte exigirá um *development build* do Expo.
- Módulos de cálculo sem DOM são candidatos a reuso no React Native. O HTML e a IA local no navegador, não.
- `mobile/` importa o backup JSON (só leitura) ou lê a nuvem após login no Cloudflare Access (WebView). Grava em `/api/state` marcações, quantidades, trocas de alimento, novas avaliações e o diário por data (`diary`: total do dia, comida fora do plano e peso); o Worker já aceita a própria origem nessa rota (PR 61, na `main` e em produção, coberto por `hevy-worker/test/state.test.js`). Fotos de evolução ficam na conta de cada pessoa (`/api/photos/*`, tabela `evolution_photos`) e só são abertas na memória da tela, sem cópia no aparelho; exames não vão para o celular. Treinos usa `/api/training/*`, sempre do banco próprio: o Hevy saiu do app e só o dono pode trazer uma última cópia. O ORBE Nutri usa `/api/nutri/*` (PubMed, caderno, IA da Cloudflare e foto do prato). O mesmo app abre no navegador, servido pelo Worker, para quem usa iPhone.
- Em aberto: demais edições pelo app, armazenamento local e migração dos dados.

A tentativa em Capacitor está só na máquina do usuário, em `~/StudioProjects/Dieta` (branch `feat/orbe-android-health-bridge`, arquivos não commitados). Não apagar sem autorização.

## Economia de contexto

- Estado, PRs abertas e auditor: ler `docs/ESTADO.md` só quando precisar.
- Não ler inteiro o HTML principal (cerca de 330 KB): localizar a função com Grep e ler só o trecho.
- Filtrar a saída dos testes para falhas e totais.
- Resolver com código e scripts antes de usar IA. Subagentes só quando o usuário pedir.
- As skills em `.claude/skills` são guias gerais: as regras deste arquivo e a paleta em `mobile/src/theme.ts` prevalecem. O foco é Android.
- Uma conversa por tarefa. Ao terminar, atualizar `docs/ESTADO.md` e sugerir uma conversa nova.
