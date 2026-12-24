# Estado do projeto

Atualize ao concluir uma etapa.

## Estado em 23/12/2026

**Backup que não iniciava:** um erro em `renderObsMacroDistribution` interrompia o `DOMContentLoaded` antes de `initializeCloudSync()` e `syncHevyWorkouts()`. Corrigido na PR #60, publicada em 23/12/2026 e confirmada pelo usuário com a conta real. Na inicialização, toda renderização deve passar por `runRenderSteps`, para que falha de tela não bloqueie a sincronização (`test/startup-sync.test.mjs`).

PRs em rascunho, sem conflito entre si:

- #57 `feat/orbe-training-integrated-module`: aba Treinos e rotas `/api/training/*`. Falta validar com dados reais.
- #58 `chore/orbe-ai-cost-optimization`: caches e limites da IA; tenta corrigir o gatilho do auditor.
- #59 `feat/orbe-wearables-foundation`: contrato de dados de wearables. Não há sincronização real.

O workflow **ORBE AI Auditor** (API da OpenAI) não inicia sozinho: o GitHub bloqueia `pull_request_target` em repositórios públicos. Deixou de ser obrigatório em 24/12/2026; para usar, inicie manualmente em Actions → ORBE AI Auditor → Run workflow, com o número da PR (gasta crédito da OpenAI, pedir autorização). Limite de 90.000 caracteres de diff. Existe ainda o repositório privado `Pintonela/ORBE-Treinos`, não analisado.

## Etapa nas PRs 67 a 77, em sequência (23/12/2026)

**Em 24/12/2026:** 67 a 78 na `main` (Worker e site em produção); migrations 0003, 0004 e 0005 aplicadas (a 0005 antes da publicação do código que a usa); ORBE Auditor deixou de ser obrigatório (seguem `tests` e `Audit gate`), trocado por revisão com agentes. Por decisão do usuário, as seguintes esperaram a rodada abaixo, uma nova revisão de todas e só então o merge, uma por vez: apontar a base para a `main`, fechar e reabrir, esperar os testes. Revisão visual feita na web com dados inventados: barra fixa de volta, listas em Planejar, cartão do ORBE Nutri em Hoje e aviso de dieta abaixo do basal ou perda acima de 1% do peso por semana. Segunda rodada enviada às PRs 69 a 77 em 24/12/2026; PR 69 revisada, com duas correções no Worker (resposta vazia do PubMed não fica guardada; 401, 403 e 429 do Hevy não contam como treino recusado). Worker da 69 testado em produção com PubMed, caderno e uma pergunta à IA reais. PR 70 revisada: sem meta de 10 a 12% para mulheres e aviso de dieta baixa mesmo sem gordura informada. Novidades depois da 77 (tipos de série) estão só locais, sem PR.

Blocos 1 a 4 na branch `feat/cargas-treino`, testados com testes automáticos e na web com nuvem, Hevy, PubMed e IA simulados. Nada confirmado no aparelho nem com serviços reais, exceto a busca do PubMed, rodada uma vez com a API verdadeira.

- **ORBE Nutri** (`hevy-worker/src/nutri.js`, `mobile/src/app/nutri.tsx`): rotas `/api/nutri/evidence`, `/notes` e `/ai`. Ao PubMed vão só temas fixos. A IA é `gpt-oss-120b` na Workers AI, com limite de 25 pedidos por dia; a proposta passa pelo validador do site e, se falhar, valem as regras. Conhecimento próprio: `nutri-base.ts` (resumos próprios com PMID) e o caderno do usuário.
- **Semana de treinos** (`training-week.ts`): regras por dias, experiência e objetivos. É sugestão; não grava no Hevy.
- **Resumo da semana** (`week-summary.ts`, `resumo.tsx`, em Hoje e Evolução): últimos 7 dias. A média da dieta usa só dias registrados por inteiro e compara com a dieta planejada atual, porque o ORBE não guarda a dieta de cada data. Cargas contra a última vez antes da semana; exercício assistido fica fora.
- **Dieta conforme o treino** (`carb-week.ts`, `carboidratos.tsx`, em Planejar): move carboidratos do descanso para os dias pesados, com o mesmo total. Não usa o ajuste geral do site: repetido, ele perdia calorias (14% em cinco vezes no teste). Só muda arroz, pão, aveia e parecidos; não desce do basal.
- **Lista de compras** (`shopping.ts`, `compras.tsx`): soma a dieta por alimento, em peso pronto. Marcações só no aparelho; "apagar dados" também as apaga.
- **Relatório em PDF** (`report.ts`, `relatorio.tsx`): 4, 8 ou 12 semanas, com `expo-print` e `expo-sharing` (novas dependências). `training-history.ts` completa os treinos do período.
- **Consistência** (`consistency.ts`, no Resumo): dias de treino das últimas 8 semanas contra a meta da avaliação.
- **Refeição livre** (`free-meal.ts`, `livre.tsx`): o site não tinha a função, só o item fixo `refeed`. O app grava um item `refeed` com calorias `null` e guarda a versão anterior em `macroDietUndoByDay`. O site mostra esse item como 0 kcal (falta corrigir lá).
- **Importar PDF** (`cloud-library.ts`, `importar-pdf.tsx`): leitura em WebView isolado, sem sessão nem rede; só o texto vai ao Worker. O Worker passou a aceitar a própria origem em `/api/drive/index`. Só funciona no celular e depois do deploy; falta testar no aparelho.
- **Treinos** (`hevy-worker/src/training*.js`): histórico no D1, catálogo, criar e substituir exercício.
- **Para publicar:** aplicar `0003_training_history.sql` e `0004_orbe_nutri_brain.sql`; o binding `[ai]` já está no `wrangler.toml`. O CI usa Node 20, sem SQLite: os testes do Worker com banco são pulados lá.

## Rodada de 24/12/2026 (enviada para as PRs 69 a 77; todas já na `main`)

Pedido do usuário: telas que criança e idoso entendam, sem perder função nem elegância. Exercícios em inglês, como no Hevy dele. Testado com testes automáticos e na web com dados inventados; nada no aparelho nem com o Hevy real.

- **Treino ao vivo** (`live-workout.ts`, `live-provider.tsx`, `treino.tsx`): começa por uma rotina ou livre; séries, descanso com aviso, troca e inclusão de exercício. Fica em `orbe-treino.json` no aparelho até ser salvo. Só séries marcadas vão para o Hevy, por `POST /api/training/workout/create` (`training-workout.js`), que procura antes um treino com o mesmo início para não duplicar. Superséries da rotina não são levadas. O aviso do descanso só toca com o app aberto; com a tela bloqueada exige `expo-notifications`, a testar no APK.
- **Refeição livre com calorias**: pergunta no ORBE Nutri (com ou sem, dia, refeição e kcal) e campo na tela da refeição. Só as calorias são conhecidas: macros continuam ausentes, e o dia fica fora das médias e do ajuste de meta.
- **Editor por refeição** (`refeicao.tsx`): mais e menos em cada alimento, um só Salvar. Planejar mostra um cartão por refeição; Ajustar começa por perder, manter ou ganhar.
- **O Hevy vai sair do app** (decisão do usuário, 24/12/2026): o Norbi passa a guardar treinos e rotinas no banco próprio. Não criar integração nova com o Hevy; ele continua só até a troca, e o histórico já copiado no D1 fica.
- **Falta:** calorias do relógio (Bloco 5).
- **Ideia do usuário, sem decisão:** abrir o app para outras pessoas. Hoje o Worker aceita um só `ALLOWED_EMAIL`; as tabelas já têm `owner_id`.

## Segunda rodada de 24/12/2026 (enviada nas PRs 69 a 77)

Onde se lê “só local” abaixo, o código já foi para essas PRs.

- **Lista aberta de exercícios:** Open Exercises Dataset (1.157, CC BY 4.0) em `mobile/src/data/exercise-library.json`, com animação carregada do repositório na versão conferida. `exercise-library.ts` liga os nomes do Hevy aos dela; os que faltam no Hevy aparecem como "lista aberta" e podem ser criados lá. Atualizar: `node scripts/atualizar-exercicios.mjs` em `mobile/`.
- **Redesenho de todas as telas:** botão principal dourado, letras maiores, ação no rodapé, explicação no "?" (`Card help`), detalhes em `More`, blocos `MenuTile`, avisos em `StateCard`. Abas: Hoje, Dieta, Treino, Evolução, Mais.
- **Nome do app: Norbi** (decidido em 24/12/2026; INPI e domínios não conferidos). Aparece no app em `BRAND` (`mobile/src/theme.ts`) e em `mobile/app.json`; a IA também se chama Norbi. O pacote `com.orbe.saude`, o site, o Worker e os nomes internos continuam ORBE.
- **Mascote** (local, 24/12/2026): panda guerreiro com juba de mico-leão e casco de tatu, desenhado em `mobile/src/domain/norbi-art.ts` e mostrado por `components/norbi.tsx`; 4 fases pela constância e 8 humores (com ofensiva em chamas). `node mobile/scripts/desenhar-norbi.mjs --icones` refaz a página `docs/icone/bichinho.html` e os PNGs. Boas-vindas em `bem-vindo.tsx`; conta e dados em `conta.tsx`.
- **IA de treino** (`workout-plan.ts`, `coach-base.ts`, `novo-treino.tsx`; só local, fora das PRs): 8 objetivos e 5 partes (mobilidade, saltos, musculação, cardio, alongamento). As regras montam sozinhas; a IA escolhe só dentro da mesma lista, e `readPlan` recusa exercício fora dela, músculo repetido ou esquecido e tempo estourado. Treinos guardados em `orbe-meus-treinos.json`, só no aparelho. Exercício da lista aberta não vai para o Hevy. Quatro temas novos no PubMed (`forca`, `endurance`, `mobilidade`, `potencia`): em produção só depois do deploy do Worker. Conferido na web com IA e PubMed simulados.
- **Semana montada** (`training-program.ts`, `week-builder.tsx`; só local): dois caminhos, para quem sabe (divisão, dias e foco de cada dia) e para quem não sabe (o app escolhe a divisão). O código calcula o volume (meta de 10 a 12 séries por músculo grande na hipertrofia, metade nos pequenos) e a IA só preenche as vagas. O app avisa o que não coube no tempo.
- **Nota de esforço (RPE)** (`EFFORTS` em `live-workout.ts`): ao fim de cada exercício contado em repetições, pela escala de Zourdos 2016 (10 = nenhuma sobrando, 9 = 1, 8 = 2, 7 = 3). Vai na última série para o Hevy, que só aceita de 6 a 10; precisa do Worker novo em produção.
- **Prática de treinador** (`coach-base.ts`): resumos nossos de vídeos públicos de Mr. Saizen (Ricardo Rocha) com Gustavo Darkside, Coach Tchellow, Samuel Meller, Vitor Bizzo e Lucas Fiuza, cada um com o que o PubMed diz. O treino recebe uma ideia de cada; as de dieta entram só nas perguntas ao Norbi. Os quatro últimos são só locais. As legendas são automáticas e, nas conversas, não separam quem fala. Sem material pago e sem hormônios. Aprender um método não depende de aprovação; o uso do nome na versão pública será conferido à parte.
- **Ensinar um método** (`coach-methods.ts`, tela “Métodos de treinadores” no Norbi): a pessoa cola a transcrição ou conta o método; a IA separa até 8 ideias com palavras próprias e diz se combinam com a base. O app filtra remédio, hormônio e estudo inexistente, e a pessoa confere antes de salvar. Cada ideia vira uma anotação do caderno com id `metodo-<assunto>-…`, sem mudança no Worker. O app não assiste ao vídeo pelo link. Testado na web com IA simulada; falta a IA real.
- **Conversa com o Norbi** (local, sem PR, 24/12/2026): `chat.ts` (regras), `chat-brain.ts` (IA só quando as regras não entendem, recebe só a frase), `chat-drafts.tsx`, `conversa.tsx`, `helper.tsx` e `workout-request.ts` (pedido de treino por escrito). Falta o celular (teclado) e a IA real.
- **Rotinas no Norbi** (local, sem PR, 24/12/2026): `routines.ts` (edição), `saved-items.ts` (aparelho e nuvem), `use-saved.ts`, `editar-rotina.tsx` e `saved/sync` no Worker. **Aplicar `0005_training_saved.sql` antes de publicar o Worker**; sem ela, tudo fica só no aparelho. As telas de substituir exercício no Hevy ficaram sem entrada e saem com o Hevy.
- **Fotos de evolução** (local, sem PR, 24/12/2026): `fotos.tsx`, `use-photos.ts`, `pick-photos.ts`, `cloud-photos.ts`, `domain/photos.ts` e `hevy-worker/src/photos.js`. Uma linha por foto, com `owner_id`; teste com duas contas. **Aplicar `0006_evolution_photos.sql` antes de publicar o Worker**; sem ela, a tela avisa que as fotos não foram ligadas. `expo-image-picker` e `expo-image-manipulator` são módulos nativos novos: câmera só testável no celular.
- **Várias contas** (local, sem PR, 24/12/2026): `ALLOWED_EMAIL` é o dono; o secret novo `ALLOWED_TESTERS` (até 20 e-mails, nunca no repositório) libera os testadores. Cada conta só vê os próprios dados; Hevy e Drive são só do dono. Conta nova começa vazia, com os primeiros passos em Hoje. Trocar de conta apaga a cópia local da anterior. Testado com duas contas na nuvem simulada.
- **Norbi no navegador** (local, sem PR): para iPhone e Android sem loja. `npm run web:publicar --prefix mobile` gera `mobile/dist-web`, servida pelo próprio Worker (`[assets]` no `wrangler.toml`). O deploy passa a rodar também quando `mobile/**` muda na `main`. Ensaio (`--dry-run`) passou; login real no iPhone ainda não testado.
- **Hevy fora do app** (local, sem PR): exercícios próprios em `training_items` (migration 0007). As rotas antigas do Hevy ficam no Worker até o APK novo substituir o atual; o site ainda as usa.
- **Semana leve, séries por músculo, foto do prato e código de barras** (local, sem PR): `light-week.ts`, `plate.ts`, `barcode.ts`, `food-capture.tsx`, rota `/api/nutri/plate` (modelo `gemma-4-26b-a4b-it`; divide o limite diário da IA; não guarda a foto). Módulo nativo novo: `expo-camera`.
- **PR 79 na `main` (24/12/2026)**, com migrations 0006 e 0007 aplicadas no D1 antes do merge. Falta: secret `ALLOWED_TESTERS`, política do Access, IA real com foto, login em iPhone. Leitura do código de barras confirmada no celular do usuário
- **Login com `[assets]`:** a Cloudflare não entrega `ctx.access` a um Worker que serve arquivos estáticos. `hevy-worker/src/access.js` confere o token do Access (`ACCESS_TEAM_DOMAIN` e `ACCESS_AUD` em `wrangler.toml`). Se a aplicação do Access for recriada, o AUD muda e precisa ser trocado ali
- **Treino guardado no Norbi** (local, sem PR, 24/12/2026): `workout/save` e `workout/delete` no Worker gravam em `training_workouts` com origem `norbi`, sem migração nova e sem Hevy. Exercício da lista aberta entra no histórico. Visto na web com dados inventados; falta o servidor real e o celular. O Worker precisa ser publicado antes do app.
- **Humor do Norbi** (`humor.ts`; só local): feliz com o dia completo ou treino hoje; bravo com 2 dias parado ou constância abaixo de 40; gelado com 5 dias (sem dieta no app: 5 e 10). Qualquer registro hoje resolve. A constância junta dias de dieta registrados e dias de treino em 7 dias. Decisão: nunca olha calorias, peso nem o que foi comido. Só muda com o app aberto: não há notificação.
- **Macros e água na tela Hoje** (só local): `MacroStrip` mostra proteína, carboidratos, gorduras e fibras do dia e de cada refeição; fibra ausente aparece como "—", e dados já salvos no aparelho só a ganham depois de "Atualizar da nuvem". Água (`water.ts`) usa `state.water` do site mais o campo novo `waterDates`, com a data: sem ele, a água da semana passada contaria como a de hoje. O site local já lê e grava `waterDates`; **o site publicado ainda descarta esse campo**, então app e site precisam subir juntos.
- **Cuidado com o corpo** (`body-care.ts`, `components/body-care.tsx`; só local): passo "Algo incomoda no seu corpo?" nos dois caminhos de criar treino. Oito áreas e "outro", cada uma com mobilidade antes, alongamento depois, exercícios a evitar e estudo conferido no PubMed. O texto livre é lido por palavras e, com nuvem, também pela IA, que só classifica: pode somar um alerta, nunca tirar. Sinal de alerta impede montar o treino. "Outro" não ganha sequência, só um treino mais leve. "Está doendo ou piorou" existe em todo exercício do treino; nos comuns, tira só o que falta daquele. Na sequência, "Piorou" abre "Pare agora", tira o resto da sequência daquela área e a pausa até a pessoa liberar. Fica só no aparelho (`orbe-cuidados.json`). As sequências e a lista de exercícios a evitar são escolha do app, não protocolo de estudo: **precisam da revisão de um fisioterapeuta antes de abrir para outras pessoas**.
- **Diário por data** (PR 78, na `main`): campo novo `diary` no estado, por data: `total` (o que foi comido do plano), `extras` (fora do plano) e `weight` (peso do dia). O app arquiva o total ao gravar, porque a marca é por dia da semana e se perderia na semana seguinte; um dia passado só é refeito se ganhar registros. O site preserva `diary` ao salvar (`normalizeState`, no ar desde 24/12/2026). Regras em `diary.ts` e `weight.ts` (gasto real: 28 dias, com mínimo de 14 dias, 8 pesos e 4 de cada 7 dias completos). Telas: `comi.tsx`, "Peso do dia" em Evolução, "Seu gasto real" em Sua meta.
- **Carga sugerida e recorde** (PR 78, na `main`): `load-advice.ts`, só regras. O recorde compara com o histórico do servidor; sem ele, não anuncia nada.
- **Tema claro e escuro** (PR 78, na `main`): segue o modo do celular (`userInterfaceStyle: automatic`). Cores em `palettes` no `mobile/src/theme.ts`; nas telas, `useColors()` e `themed()`, nunca cor fixa. `action` é o botão dourado, `goldSoft` o texto e `progress` as barras. Conferido na web; falta no aparelho (barra de status, abertura e teclado).
- **Ajudante flutuante** (`helper.tsx`) nas cinco abas: pode ser arrastado e abre dica, pergunta à IA, dieta e treino. **Barra flutuante** (`tab-bar.tsx`): botões parados, com nomes, como a do WhatsApp; aprovada na web. Conferidos só na web.
- **Desempenho:** provider voltou a ser otimizado pelo React Compiler, leituras do Hevy ficam 1 min em memória, busca de exercícios não refaz o cruzamento a cada letra; saíram `expo-device` e `expo-web-browser`.
- **Conferido:** 150 testes do app, 62 do Worker, 99 do site; telas e quatro caminhos na web com dados inventados. **Falta:** aparelho real, teclado aberto sobre os rodapés, voltar do Android, PDF, ganho de velocidade medido.

## App Expo (`mobile/`)

- Versão 1.2.0 (`versionCode` 3), visual novo em todas as telas, publicada em partes em 23/12/2026: anel em órbita (`src/components/orbit.tsx`, usa `react-native-svg`, que o Expo Go já traz), barras de macros e fundo mais escuro em todas as telas. Só mostra dados que existem; passos, sono e energia entram com o relógio. Cores dos macros em gráficos conferidas para daltonismo.
  - Planejar: calorias por dia e refeições do dia tocado (só leitura). Evolução: gráfico de peso, gordura e cintura, só com medidas informadas.
  - Treinos: Hevy por `GET /api/workouts`, só leitura, até 3 páginas de 5 (o tamanho que o site usa), no máximo a cada 15 minutos. Testado com o código do Worker e um Hevy simulado; **falta confirmar no aparelho**. `cloud-bridge.tsx` é a ponte comum de leitura e gravação.
  - Cargas e repetições: o Worker acrescenta `setDetails` a cada exercício (tipo, carga, repetições, distância, duração, RPE), sem mudar `sets`, que o site e a pontuação usam. O app mostra série por série e a maior carga do treino anterior com o mesmo nome de exercício, entre os treinos recebidos; em exercício assistido, a carga é a ajuda, e o Hevy não a distingue. Feito em 23/12/2026; só aparece no celular com o APK final.
  - Trocar alimento (`src/domain/swaps.ts`, no lápis de Hoje): mesmas opções e regra do site, só naquela refeição ou na semana toda, com volta ao original. O site não adiciona nem remove alimentos; a troca mantém a posição e por isso não desloca as marcações.
  - Nova avaliação (`src/app/avaliar.tsx`, em Evolução): grava o mesmo registro do formulário do site. `src/domain/body-assessment-engine.mjs` é cópia do motor da raiz e `swap-table.ts` é cópia da tabela do site: testes acusam diferença.
  - O APK 1.2.0 gerado em 23/12/2026 **não tem** troca nem avaliação.
- **Decisão do usuário (23/12/2026):** testar tudo na web e só gerar o próximo APK na versão final.
- `npm run teste --prefix mobile` abre o app em `http://localhost:8090` com nuvem simulada (Worker real, banco em memória, Hevy inventado). Nunca toca na nuvem de verdade.
- Erro do site corrigido (cache v9): ao reabrir, o alimento trocado recebia a composição do original (tilápia no lugar do frango ia de 166 para 207 kcal). `getSwapReference` usa a opção escolhida e conserta trocas já salvas; `test/food-swap.test.mjs`.
- Versão 1.0.0 na `main` pela PR 62 (merge `75a9fa2`, 23/12/2026).
- Versão 1.1.0 (`versionCode` 2) na `main` pela PR 63 (merge `e6e0d5f`, 23/12/2026). Mudança de quantidade confirmada pelo usuário no aparelho e no site no mesmo dia:
  - Muda a quantidade dos alimentos de hoje (`src/domain/quantity.ts`, tela `src/app/editar.tsx`), com a mesma conta e as mesmas unidades do site; os testes comparam com o motor do próprio site. Vale para toda semana naquele dia, como no site.
  - Usa a fila e o `cloud-write.ts` das marcações. Se a quantidade mudou no site nesse meio-tempo, a do site fica e o app avisa.
  - Não edita alimento zerado (o celular não tem as tabelas nutricionais) nem refeição livre. Adicionar e remover alimentos ficou para depois: `checks` usa o índice do item e as marcações se deslocariam.
  - `allowBackup: false`: dieta e medidas não vão para o backup do Google.
- Conflito falso no site, corrigido na mesma PR: ao abrir, `nutrition-engine.js` refaz as contas e muda a última casa decimal; o site via isso como mudança local e pedia escolha de versão, mesmo em edições dele próprio. `comparableState` passou a ignorar esse ruído (cache v8).
- `mobile/package-lock.json` e `.claude/` existem só na máquina do usuário: passam do limite de 90.000 caracteres do auditor. Decidir como publicar.

- Abre no Expo Go do usuário (Android) por `npm start --prefix mobile`, na mesma rede. A porta 8081 precisou ser liberada no firewall do Windows.
- A primeira importação de backup falhou no aparelho por falta de permissão de leitura: o `expo-document-picker` copia para fora da pasta do app no Expo Go. Trocado por `File.pickFileAsync`. Confirmado no aparelho pelo usuário em 23/12/2026.
- A prévia no navegador não cobre o código nativo de arquivos.
- Login na nuvem (só leitura): `src/components/cloud-login.tsx` abre o Cloudflare Access em um WebView e lê a página `/api/state`. Não muda o Worker e o app não acessa senha nem token. No 1º teste no aparelho a busca não terminava: no Android a mensagem do WebView traz só a origem, e o filtro exigia o caminho. Corrigido, com limite de 30 s. Login e busca confirmados no aparelho pelo usuário em 23/12/2026; falta comparar os números.
- O Access oferece hoje só "Cloudflare account". Entrar nela pelo Google pode ser recusado dentro do WebView; a alternativa é ligar o código por e-mail (One-time PIN) no Access.
- Marcar consumo pelo celular (servidor e site publicados pela PR 61, merge `e84d14a`, em 23/12/2026): `mobile/src/data/cloud-write.ts` roda no WebView, lê o estado completo, altera só `checks`/`checkDates` e grava com a versão; em 409 refaz sobre a versão nova. Fila local para falta de internet.
  - Worker: `/api/state` aceita a própria origem.
  - Site: guarda a impressão digital da última sincronização e aceita a nuvem sozinho quando não há mudança local. Sem isso, cada gravação do celular viraria conflito.
  - Testado com Worker real em memória e em navegador com nuvem fictícia. Marcação confirmada pelo usuário no aparelho em 23/12/2026: apareceu no site com algum atraso, de causa não apurada. Desmarcar ainda não foi confirmado.
- Fora de casa: `npx expo start --tunnel` em `mobile/` (exige `npx expo login`, já feito nesta máquina). Funcionou nos dados móveis.
- **APK de teste** gerado localmente em 23/12/2026 (1.0.0, 34,5 MB, só arm64, assinatura de teste pública; instalado no aparelho do usuário no mesmo dia, falta confirmar login e marcação nele): `mobile/dist/ORBE-Saude-teste.apk`; a 1.1.0 está em `mobile/dist/ORBE-Saude-1.1.0-teste.apk`, instalada no aparelho. Ignorados pelo Git. Para gerar de novo:
  - Java 21 em `~/.jdks`, SDK em `%LOCALAPPDATA%/Android/Sdk`. `npx expo prebuild --platform android --no-install` cria `android/` e altera os scripts `android`/`ios` do `package.json` (desfazer).
  - O caminho do projeto é longo demais para o ninja no Windows: compilar em uma cópia em `C:/ob`, sem as pastas `.cxx` e `android/build`.
  - `gradlew app:assembleRelease -PreactNativeArchitectures=arm64-v8a` com um `--init-script` que passa `-DCMAKE_OBJECT_PATH_MAX=240` em `defaultConfig.externalNativeBuild.cmake.arguments` de cada módulo Android. O padrão (1024) falha, e 170 também.
  - Antes do uso definitivo, criar assinatura própria. Trocar a assinatura exige desinstalar o app. A tentativa em Capacitor usa o mesmo `com.orbe.saude`.

## Próximos passos

Lista completa e ordem em `docs/ROTEIRO.md`. Pendências desta etapa:

1. Comparar os números da nuvem com o ORBE atual.
2. Separar o estado único do D1 em tabelas com data e origem, sem apagar o antigo.
