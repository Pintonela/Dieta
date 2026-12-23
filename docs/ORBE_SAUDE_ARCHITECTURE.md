# ORBE Saúde — Arquitetura de Produto e Plano de Integração

**Status:** proposta de arquitetura baseada na inspeção do repositório em 23/12/2026.  
**Repositório principal:** `Pintonela/Dieta` (aplicação já identificada no código como ORBE Saúde).  
**Princípio:** evoluir a aplicação existente; não criar um segundo produto paralelo.

## 1. Visão do produto

ORBE Saúde é uma plataforma pessoal, longitudinal e integrada para acompanhar e melhorar a saúde e a evolução corporal ao longo dos anos. Os módulos devem compartilhar identidade, autenticação, dados e contexto, preservando a origem e a data de cada informação.

Pilares de produto:

1. **Planejamento:** perfil, dados iniciais, objetivos, avaliações físicas e histórico de medidas.
2. **Treinamento:** rotinas, sessões, exercícios, séries, cargas, desempenho e histórico.
3. **Nutrição:** planejamento alimentar, ingestão registrada, metas energéticas e macronutrientes.
4. **Saúde diária:** atividade, sono, passos, frequência cardíaca, gasto energético e outros dados de dispositivos compatíveis.
5. **Análise longitudinal:** tendências e relações entre avaliações, treinamento, nutrição, atividade e sono.
6. **Conhecimento científico:** pesquisa, recuperação e síntese de evidências com fontes rastreáveis.
7. **Experiência ORBE:** identidade visual própria, acessibilidade, desempenho e animações com propósito.

## 2. Estado atual verificado no repositório

A branch `main` contém:

- Aplicação principal em `dieta_evolu_o_recomposi_o_corporal.html`, com módulos ES separados para nutrição, avaliação corporal, pontuação e IA.
- Navegação atual: Hoje, Planejar, Evolução e Mais.
- Avaliação corporal em `body-assessment-engine.mjs` e testes dedicados.
- Motor nutricional em `nutrition-engine.js` e testes dedicados.
- ORBE Nutri em `orbe-nutri-ai.js` e `orbe-nutri-ai-core.mjs`, com recuperação da biblioteca do Google Drive e inferência local com modelos pequenos.
- Persistência local e sincronização de estado na nuvem via Cloudflare Worker + D1.
- Integração Hevy existente no Worker principal, mas atualmente limitada à listagem resumida de treinos em `GET /api/workouts` (páginas limitadas; a UI carrega poucos itens).
- A área de treinos existente fica como subvisão dentro de Evolução; não é ainda um módulo de treinamento completo.
- Um repositório separado `Pintonela/ORBE-Treinos` já contém normalizadores de domínio, interface de treinos/exercícios/rotinas, endpoints de leitura Hevy e testes de contrato.
- O Worker separado usa Cloudflare Access e allowlist próprios. A UI separada e o Worker separado não devem ser simplesmente incorporados por iframe ou link: isso manteria autenticação, navegação e experiência fragmentadas.
- Os workflows de teste, auditoria estática/CodeQL, auditoria semântica e deploy do Worker já existem. O último push verificado em `main` concluiu os workflows de teste, auditoria e deploy com sucesso.

## 3. Arquitetura-alvo

### 3.1 Aplicação única, módulos desacoplados

Manter uma aplicação ORBE Saúde e transformar os pilares em módulos internos com contratos claros:

- `planning`: perfil, objetivos, avaliações e medidas.
- `training`: catálogo, rotinas, sessões, séries e métricas de desempenho.
- `nutrition`: dietas, refeições, alimentos, macros e ingestão.
- `wearables`: importação e proveniência de dados de saúde diária.
- `evidence`: fontes científicas, documentos, indexação e citações.
- `insights`: análises longitudinais e explicações com rastreabilidade.

A UI pode continuar sendo entregue como PWA enquanto a estrutura interna evolui. Evitar uma reescrita integral antes de haver testes de regressão suficientes.

### 3.2 Backend e dados

- Reaproveitar o Worker principal e o D1 já utilizados pelo ORBE Saúde.
- Evitar um segundo login/allowlist para o módulo de treinamento.
- Manter segredos de integrações exclusivamente no servidor.
- Criar endpoints versionados e específicos por domínio.
- Separar dados brutos importados, dados normalizados e métricas derivadas.
- Registrar fonte, horário de observação, horário de sincronização, unidade, fuso e qualidade/estado de cada dado.
- Preservar dados originais e histórico; sincronizações parciais ou falhas não podem apagar dados válidos.
- Usar idempotência e chaves externas para impedir duplicação de sessões e observações.
- Não misturar estimativas com medições observadas nem pontuações proprietárias com métricas clínicas.

### 3.3 Integração de treinamento e Hevy

Reaproveitar os normalizadores e testes de `Pintonela/ORBE-Treinos`, migrando a capacidade para a API principal. A primeira etapa deve permanecer somente leitura:

- histórico paginado de treinos;
- detalhes completos de uma sessão;
- catálogo de exercícios;
- rotinas e detalhes;
- histórico por exercício.

Antes de depender de campos ou limites, validar contratos com documentação oficial e respostas anonimizadas. Não enviar chaves Hevy ao navegador. Manter o Worker atual como único ponto de autenticação e autorização.

### 3.4 Dispositivos e Samsung Health

A PWA web não deve presumir acesso direto aos dados privados do Samsung Health. A integração deve ser investigada por caminhos suportados no Android, especialmente Health Connect e/ou SDK oficial da Samsung, considerando permissões por tipo de dado, compatibilidade do dispositivo, sincronização e disponibilidade real de cada métrica.

Primeiro escopo a avaliar: passos, distância, calorias ativas, sessões de exercício, sono e frequência cardíaca. HRV, pontuação de energia e outros indicadores só entram se a fonte realmente os disponibilizar por API autorizada. Guardar a proveniência e não inventar equivalências.

### 3.5 Inteligência científica

- Usar fontes primárias e bases reconhecidas (por exemplo, PubMed/Europe PMC), diretrizes e revisões sistemáticas.
- Armazenar metadados da fonte, DOI/PMID, data, desenho do estudo e links.
- Distinguir evidência observacional, ensaios, revisões, consenso e opinião.
- Exigir citações rastreáveis para afirmações científicas.
- Não transformar uma nova publicação em alteração automática de plano pessoal.
- Atualizações devem ser avaliadas, comparadas e apresentadas para validação quando afetarem recomendações.

## 4. Orquestração de agentes com custo mínimo

Adotar agentes sob demanda, não uma rede de agentes sempre ativa.

1. Um orquestrador leve classifica a tarefa e decide se IA é realmente necessária.
2. Regras determinísticas, validações e consultas SQL resolvem o que não exige modelo.
3. Modelos locais/pequenos atendem tarefas simples e privadas quando a qualidade for suficiente.
4. Modelos mais capazes são escalados apenas para tarefas complexas, ambíguas ou de alto impacto.
5. Agentes especializados compartilham resultados estruturados e compactos; não reenviam o histórico integral.
6. Cachear resultados de pesquisa/indexação e deduplicar chamadas.
7. Medir tokens, custo, latência, taxa de falha e utilidade por tarefa.
8. Toda recomendação importante deve ter fonte, dados utilizados, data e limitações.

Agentes candidatos: orquestrador, nutrição, treinamento, análise corporal, pesquisa científica/documentos, UI/UX, motion design, infraestrutura e auditoria de código. Criar cada agente somente quando houver uma tarefa e benefício mensuráveis. Os agentes de UI e animação devem trabalhar em design tokens, componentes e guidelines compartilhados, não em interfaces desconectadas.

## 5. Identidade visual

Desenvolver a identidade visual final após estabilizar a arquitetura dos módulos e os principais fluxos. O trabalho deve resultar em linguagem visual original, sem copiar produtos existentes:

- design tokens, paleta, tipografia e escala;
- sistema de ícones e ilustrações;
- componentes, estados e padrões de navegação;
- visualizações de dados e gráficos acessíveis;
- motion design com respeito a `prefers-reduced-motion`;
- responsividade, legibilidade e desempenho.

Referências de mercado podem orientar critérios de qualidade, mas não devem ser copiadas.

## 6. Plano de execução intensivo — próximas 48 horas

### Fase A — integração de treinamento
- Migrar e testar os normalizadores de domínio.
- Expandir o Worker principal com endpoints de leitura protegidos.
- Incorporar Treinos como módulo de primeira classe na navegação do ORBE.
- Exibir histórico, detalhes, exercícios e rotinas sem duplicar autenticação.
- Manter a área de Evolução focada na análise corporal e usar os treinos como fonte de dados.

### Fase B — planejamento e dados compartilhados
- Mapear o modelo atual de estado e histórico.
- Definir contratos compartilhados para avaliações, objetivos, treino e nutrição.
- Garantir que a dieta use a avaliação mais recente válida e indique a origem/data.

### Fase C — agentes e evidência
- Auditar os agentes existentes, medir custos e eliminar chamadas redundantes.
- Formalizar política de escalonamento de modelos, cache e limites.
- Mapear fluxo de busca científica, PDFs e citações.

### Fase D — wearables
- Verificar opções oficiais Samsung Health/Health Connect.
- Definir um conector Android mínimo e uma matriz de dados/permissões.
- Não declarar sincronização funcional sem teste em dispositivo real.

### Fase E — experiência e validação
- Melhorar a navegação e consistência visual dos módulos integrados.
- Validar responsividade, acessibilidade e movimento reduzido.
- Rodar testes de regressão, worker, segurança e auditoria.
- Implantar somente após revisão da PR e validação de produção.

## 7. Critérios de aceite

- Uma única experiência ORBE Saúde, sem login ou interface paralela de treinamento.
- Dados de cada fonte com origem, data, unidade e estado de sincronização.
- Nenhuma perda ou duplicação silenciosa de histórico.
- Segredos apenas no servidor.
- Testes automatizados cobrindo rotas, normalização, permissões e regressões.
- Agentes acionados sob demanda, com consumo medido.
- Integrações com dispositivos descritas conforme o que foi realmente validado.
- Identidade visual original, consistente e acessível.
- Nenhum merge ou deploy de mudança de risco sem auditoria e autorização apropriada.

## 8. Limite do prazo

A meta de 48 horas deve ser tratada como uma entrega intensiva de uma versão integrada e verificável. Integrações que dependam de SDKs, aprovação de plataformas, hardware ou validação externa podem exigir etapas posteriores; não serão marcadas como concluídas sem evidência real.
