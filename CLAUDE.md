# ORBE Saúde (repositório `Dieta`)

App pessoal de nutrição, treino e evolução corporal. Trabalhe em **português brasileiro**, em etapas pequenas, com instruções explícitas de onde clicar e qual comando rodar.

## Regras de trabalho

- Não fazer commit, push, PR, merge, deploy nem exclusão de recursos sem autorização explícita.
- Nunca pedir, exibir ou gravar tokens, senhas, `.pem` ou secrets. **O repositório é público**: nada de dados pessoais ou de saúde aqui.
- Antes de editar, conferir branch, working tree e diff. Não sobrescrever trabalho local.
- Separar o que foi testado automaticamente do que foi validado à mão. Não declarar integração pronta sem teste em aparelho real.
- Não fazer upgrades em massa nem `npm audit fix --force`.
- Push na `main` que toque `hevy-worker/**` faz **deploy automático em produção**. A `main` também alimenta o GitHub Pages.

## Comandos

```sh
node --test test/*.test.mjs        # app
npm test --prefix hevy-worker      # Worker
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
| `hevy-worker/` | Cloudflare Worker + D1: `/api/workouts`, `/api/state`, `/api/drive/*` |

- Estado em `localStorage`, chave `dieta_evolucao_adensamento_v2`; depois sincroniza com o D1 usando versão otimista (`409` = conflito, o usuário escolhe a cópia).
- Autenticação: Cloudflare Access + secret `ALLOWED_EMAIL`. Secrets só no Worker. Detalhes em `hevy-worker/README.md`.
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
- Em aberto: pasta do app, login no Cloudflare Access a partir do app nativo, armazenamento local e migração dos dados.

A tentativa em Capacitor está só na máquina do usuário, em `~/StudioProjects/Dieta` (branch `feat/orbe-android-health-bridge`, arquivos não commitados). Não apagar sem autorização.

## Estado em 23/12/2026

**Backup que não iniciava:** um erro em `renderObsMacroDistribution` interrompia o `DOMContentLoaded` antes de `initializeCloudSync()` e `syncHevyWorkouts()`. Corrigido no branch `fix/backup-inicializacao`; confira se já chegou à `main`. Na inicialização, toda renderização deve passar por `runRenderSteps`, para que falha de tela não bloqueie a sincronização (`test/startup-sync.test.mjs`).

PRs em rascunho, sem conflito entre si:

- #57 `feat/orbe-training-integrated-module`: aba Treinos e rotas `/api/training/*`. Falta validar com dados reais.
- #58 `chore/orbe-ai-cost-optimization`: caches e limites da IA; tenta corrigir o gatilho do auditor.
- #59 `feat/orbe-wearables-foundation`: contrato de dados de wearables. Não há sincronização real.

O workflow **ORBE AI Auditor** (API da OpenAI) falha com `startup_failure` nas PRs #58 e #59; causa não confirmada. Existe ainda o repositório privado `Pintonela/ORBE-Treinos`, não analisado.
