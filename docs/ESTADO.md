# Estado do projeto

Atualize ao concluir uma etapa.

## Estado em 23/12/2026

**Backup que não iniciava:** um erro em `renderObsMacroDistribution` interrompia o `DOMContentLoaded` antes de `initializeCloudSync()` e `syncHevyWorkouts()`. Corrigido na PR #60, publicada em 23/12/2026 e confirmada pelo usuário com a conta real. Na inicialização, toda renderização deve passar por `runRenderSteps`, para que falha de tela não bloqueie a sincronização (`test/startup-sync.test.mjs`).

PRs em rascunho, sem conflito entre si:

- #57 `feat/orbe-training-integrated-module`: aba Treinos e rotas `/api/training/*`. Falta validar com dados reais.
- #58 `chore/orbe-ai-cost-optimization`: caches e limites da IA; tenta corrigir o gatilho do auditor.
- #59 `feat/orbe-wearables-foundation`: contrato de dados de wearables. Não há sincronização real.

O workflow **ORBE AI Auditor** (API da OpenAI) não inicia sozinho: o GitHub bloqueia `pull_request_target` em repositórios públicos. Ele é obrigatório para o merge na `main`; inicie manualmente em Actions → ORBE AI Auditor → Run workflow, com o número da PR (gasta crédito da OpenAI, pedir autorização). Limite de 90.000 caracteres de diff. Existe ainda o repositório privado `Pintonela/ORBE-Treinos`, não analisado.

## App Expo (`mobile/`, branch `feat/app-expo`)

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
- **APK de teste** gerado localmente em 23/12/2026 (34,5 MB, só arm64, assinatura de teste pública; instalado no aparelho do usuário no mesmo dia, falta confirmar login e marcação nele): `mobile/dist/ORBE-Saude-teste.apk`, ignorado pelo Git. Para gerar de novo:
  - Java 21 em `~/.jdks`, SDK em `%LOCALAPPDATA%/Android/Sdk`. `npx expo prebuild --platform android --no-install` cria `android/` e altera os scripts `android`/`ios` do `package.json` (desfazer).
  - O caminho do projeto é longo demais para o ninja no Windows: compilar em uma cópia em `C:/ob`, sem as pastas `.cxx` e `android/build`.
  - `gradlew app:assembleRelease -PreactNativeArchitectures=arm64-v8a` com um `--init-script` que passa `-DCMAKE_OBJECT_PATH_MAX=240` em `defaultConfig.externalNativeBuild.cmake.arguments` de cada módulo Android. O padrão (1024) falha, e 170 também.
  - Antes do uso definitivo, criar assinatura própria. Trocar a assinatura exige desinstalar o app. A tentativa em Capacitor usa o mesmo `com.orbe.saude`.

## Próximos passos

1. Comparar os números da nuvem com o ORBE atual.
2. Confirmar login e marcação no APK; depois editar refeições e registrar avaliação.
3. Ajustar o visual da tela Hoje com as imagens que o usuário vai enviar.
4. Treinos do Hevy.
5. Separar o estado único do D1 em tabelas com data e origem, sem apagar o antigo.
6. Relógio (*development build*), IA e visual definitivo.
