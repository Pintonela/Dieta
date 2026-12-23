# ORBE Saúde — Integração de wearables

**Status:** contrato de dados e arquitetura inicial; ainda não há sincronização com dispositivo implementada.  
**Objetivo:** incorporar dados do Samsung Health/Galaxy Watch e, depois, de outras fontes compatíveis sem duplicar medições ou misturar métricas diferentes.

## 1. Descoberta técnica

### Samsung Health Data SDK

A documentação oficial atual aponta o Samsung Health Data SDK v1.1.0 como caminho direto para dados próprios do Samsung Health.

O SDK lista leitura de:
- Energy Score (medição diária de prontidão física e mental).
- Activity Summary: tempo ativo, calorias ativas, calorias totais e distância.
- Passos, frequência cardíaca, sono e composição corporal.
- Outros tipos de saúde, conforme permissões e disponibilidade.

A documentação do `ActivitySummaryType` informa que o resumo consolida dados do telefone e wearables conectados, evitando sobreposição quando mais de um dispositivo foi usado. A documentação do `EnergyScoreType` descreve o score como medição diária baseada em sono, atividade e frequência cardíaca.

Requisitos publicados:
- Samsung Health 6.30.2 ou superior.
- Android 10 (API 29) ou superior.
- Java 17 ou superior.
- Não funciona em emuladores.
- Consentimento explícito do usuário para cada tipo de dado.
- Developer mode serve somente para teste/debug. A distribuição do app com o SDK exige solicitação e aprovação de parceria Samsung, com registro do package name e assinatura SHA-256.

### Health Connect

Health Connect é o caminho interoperável para dados compartilhados por diferentes apps Android. Samsung Health sincroniza com Health Connect desde a versão 6.22.5, desde que o usuário ative a integração e conceda permissões em Samsung Health > Configurações > Health Connect.

Mapeamentos publicados pela Samsung incluem:
- Passos → `StepsRecord`.
- Sessões de exercício → `ExerciseSessionRecord`.
- Calorias de exercícios → `TotalCaloriesBurnedRecord`.
- Frequência cardíaca → `HeartRateRecord`.
- Sono e estágios → `SleepSessionRecord`.
- Distância → `DistanceRecord`.

Limitação importante: a Samsung informa que os dados do rastreador de atividade diária do Samsung Health não são sincronizados com Health Connect. Para calorias ativas diárias, tempo ativo e Energy Score, a integração direta com Samsung Health Data SDK é a opção mais completa.

Health Connect 1.1.0 é a versão estável consultada. Acesso ao histórico anterior a 30 dias exige permissão adicional de histórico; leituras em segundo plano também têm permissão separada. O primeiro fluxo deve ser de leitura em primeiro plano, com permissões mínimas.

## 2. Estratégia de integração

Adotar duas fontes complementares:

1. **Samsung Health Data SDK:** fonte preferencial para Energy Score e Activity Summary Samsung (calorias ativas/totais, tempo ativo, distância), além de dados Samsung que não são sincronizados ao Health Connect.
2. **Health Connect:** fonte interoperável para dados padrão e futuras integrações com outros apps/dispositivos Android.

Não somar registros equivalentes das duas fontes. Guardar a origem de cada registro e escolher uma fonte canônica por métrica/dia, com regra de prioridade explícita. Preservar registros brutos normalizados para auditoria, sem criar estimativas para preencher lacunas.

O primeiro conector será Android nativo. A PWA atual não consegue acessar Health Connect ou Samsung Health Data SDK diretamente pelo navegador. A proposta é manter a interface web do ORBE e adicionar um app Android com bridge nativa segura (preferencialmente Capacitor 8 com plugin Kotlin próprio), sem criar uma segunda experiência de produto.

## 3. Contrato normalizado

Arquivo inicial: `packages/domain/src/wearables.js`.

Cada observação aceita deve preservar:
- fonte e ID externo do registro;
- métrica, valor e unidade;
- início, fim e horário de observação;
- horário de sincronização;
- dispositivo de origem;
- offset de fuso horário;
- estágio de sono quando aplicável.

O normalizador rejeita fontes, unidades, métricas, timestamps e valores inválidos. A deduplicação usa `source + recordId`; IDs iguais em fontes diferentes continuam sendo registros diferentes. A camada de domínio não calcula valores ausentes e não transforma Energy Score em indicador clínico.

## 4. Regras de qualidade e segurança

- Solicitar apenas permissões de leitura necessárias para cada funcionalidade.
- Permitir revogar a conexão e interromper sincronizações.
- Exibir fonte, dispositivo, horário da observação e última sincronização.
- Diferenciar calorias ativas de calorias totais e calorias de exercício.
- Não somar passos ou calorias duplicados entre fontes.
- Não tratar Energy Score como diagnóstico ou substituto de avaliação clínica.
- Respeitar fusos horários, mudanças de horário e limites de histórico.
- Fazer sincronização idempotente e preservar histórico mesmo quando uma fonte fica temporariamente indisponível.
- Preferir processamento local; enviar ao Worker somente registros normalizados necessários para o histórico longitudinal.
- Não solicitar permissões de escrita no Samsung Health ou Health Connect nesta fase.

## 5. Sequência de implementação

### Fase 1 — contrato (esta branch)
- Modelo normalizado.
- Validação de unidades e timestamps.
- Deduplicação por fonte/ID.
- Testes de domínio.

### Fase 2 — Android bridge
- Criar app Android nativo mantendo a PWA como interface principal.
- Implementar Health Connect 1.1.0 com permissões mínimas e leitura em primeiro plano.
- Preparar adaptador Samsung Health Data SDK, condicionado ao SDK oficial e developer mode.
- Testar em aparelho físico; emulador não valida Samsung Health Data SDK.

### Fase 3 — persistência e sincronização
- Endpoint autenticado no Worker principal.
- D1 com chave idempotente e proveniência.
- Sincronização incremental e recuperação após falhas.
- Permissão de histórico somente se o usuário autorizar e o caso de uso exigir.

### Fase 4 — painel de saúde diária
- Passos, atividade, calorias ativas/totais, exercício, sono e frequência cardíaca.
- Energy Score identificado explicitamente como métrica Samsung.
- Tendências diárias, semanais e históricas.

## 6. Validação necessária no dispositivo

Antes de declarar a integração funcional, validar em um Android real:
- versão do Android;
- versão do Samsung Health;
- se Health Connect está habilitado e sincronizando;
- permissões concedidas;
- quais métricas e períodos históricos realmente estão disponíveis;
- comportamento de sincronização após o relógio enviar dados ao celular.

A sincronização do relógio com o celular pode atrasar alguns dados; a Samsung informa que a frequência cardíaca contínua pode não ser enviada imediatamente para economizar bateria. O ORBE deve mostrar o horário real da última sincronização, não presumir atualização em tempo real.

## 7. Fontes oficiais consultadas

- Samsung Health Data SDK — introdução: https://developer.samsung.com/health/data/guide/introduction.html
- Samsung Health Data SDK — release notes: https://developer.samsung.com/health/data/release-note.html
- Samsung Health Data SDK — tipos de dados: https://developer.samsung.com/health/data/guide/features/data-types.html
- Samsung Health Data SDK — ActivitySummaryType: https://developer.samsung.com/health/data/api-reference/-shd/com.samsung.android.sdk.health.data.request/-data-type/-activity-summary-type/index.html
- Samsung Health Data SDK — EnergyScoreType: https://developer.samsung.com/health/data/api-reference/-shd/com.samsung.android.sdk.health.data.request/-data-type/-energy-score-type/index.html
- Samsung Health Data SDK — processo de desenvolvimento/distribuição: https://developer.samsung.com/health/data/process.html
- Samsung Health via Health Connect: https://developer.samsung.com/health/blog/en/accessing-samsung-health-data-through-health-connect
- Health Connect 1.1.0: https://developer.android.com/jetpack/androidx/releases/health-connect
- Capacitor 8 Android: https://capacitorjs.com/docs/v8/android
