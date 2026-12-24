# Roteiro até a versão final do app

Meta definida pelo usuário em 23/12/2026: o app final tem tudo o que o site já faz, mais o que foi começado no ChatGPT. Levantado a partir das PRs 1 a 66, do handoff e do código do site. Marque o que concluir; o APK só é gerado no fim.

## Pronto no app

- [x] Hoje: marcar consumo, mudar quantidade, trocar alimento
- [x] Planejar: ver calorias e refeições de cada dia
- [x] Evolução: gráficos e nova avaliação com todos os métodos, TMB e GET
- [x] Treinos: 15 mais recentes do Hevy
- [x] Cargas e repetições por série

## Redesign único (vale para todos os blocos)

Pedido do usuário em 23/12/2026: um aplicativo só, com identidade visual própria, em que tudo o que ele planejou fique mais claro, mais bem-acabado e mais eficiente que no site. Não é copiar as telas do site.

- [x] Base da identidade: fundo escuro, roxo e dourado, anel em órbita, gráficos próprios
- [ ] Cada função entra redesenhada: menos toques, uma ideia principal por tela
- [ ] Cada número importante explica de onde veio (data da avaliação, fórmula, origem do dado) em linguagem simples
- [ ] Mesmos componentes, textos e navegação em todas as telas
- [ ] Ícone, abertura e telas vazias com a mesma identidade
- [ ] Revisão do conjunto com o usuário, na web, antes do APK

## Bloco 1: calorias e dieta pela avaliação (PRs 7 a 32, 37)

- [x] Usar o GET da avaliação mais recente como meta do dia (`getLatestAssessmentEnergy`), com a data dela. Avaliação incompleta não recupera GET antigo
- [x] Metas: kcal, proteína em g/kg, carboidratos e gorduras em % (`getMacroSettings`, `balanceMacroPercentages`, `calculateMacroGramTargets`)
- [x] Ajustar as quantidades para bater a meta, com prévia, aplicar e reverter (`buildMacroAdjustmentPreview` em `nutrition-engine.js`); alimentos prioritários
- [x] Copiar dieta entre dias; modelos de dieta salvos
- [x] Alimento zerado volta pela tabela; nutrientes completos do dia
- [x] Refeição livre, com calorias opcionais e pergunta no ORBE Nutri (sem calorias, o site ainda mostra 0 kcal)
- [x] Editar a refeição inteira com mais e menos

## Bloco 2: treinos completos do Hevy (PR 57, repositório ORBE-Treinos)

- [x] Histórico completo. Hoje `/api/workouts` vai até a página 5; a API oficial aceita `pageSize` de no máximo 10
- [x] Guardar o histórico no D1, com origem, para não buscar tudo a cada vez
- [x] Exercícios, rotinas e evolução de carga por exercício
- [x] Catálogo completo de exercícios do Hevy, com busca e filtros (pedido em 23/12/2026)
- [x] Criar exercício personalizado e substituir exercício em uma rotina. A API do Hevy não edita nem exclui exercícios
- [x] Treino ao vivo a partir da rotina, com descanso e gravação no Hevy (falta testar com o Hevy real)
- [ ] Criar rotina pelo app
- [x] Decidir o que aproveitar da PR 57. Ela usa `pageSize` 20, acima do limite oficial, e nunca foi testada com a conta real

## Bloco 3: evolução e saúde

- [x] Pontuação de nutrição (`scoring.mjs`), só com o dia inteiro registrado
- [x] Consistência de treinos, no Resumo da semana
- [x] Meta, projeção e balanço calórico semanal
- [x] Excluir avaliação
- [ ] Fotos e exames em PDF: hoje ficam fora do celular por decisão de privacidade; confirmar com o usuário

## Bloco 4: ORBE Nutri (PRs 39 a 51, 58)

- [x] Rascunho de dieta pela avaliação mais recente, com revisão antes de aplicar
- [x] Conversa e consulta aos PDFs da biblioteca
- [x] IA na nuvem, pela Cloudflare (decisão do usuário em 23/12/2026)
- [x] Estudos do PubMed filtrados por qualidade, com busca pelos pesquisadores de referência
- [x] Base inicial de conclusões conferidas e caderno em que o usuário ensina a IA
- [x] Até três objetivos em ordem, com altura, peso, idade e sexo vindos da avaliação
- [x] Semana de treinos sugerida pela avaliação
- [ ] Testar (migrations 0003 e 0004 já aplicadas) a IA real, o PubMed e o Hevy pelo servidor publicado
- [x] Importar PDF novo pelo app (falta testar no aparelho, depois do deploy)

## Ideias para tornar o app único (sugeridas, falta o usuário escolher)

- [x] Resumo da semana: dieta cumprida, carga dos treinos e medidas em uma tela (`mobile/src/domain/week-summary.ts`)
- [x] Carboidratos do dia conforme o treino do Hevy (`mobile/src/domain/carb-week.ts`)
- [x] Lista de compras da dieta da semana
- [x] Relatório de evolução em PDF para levar ao nutricionista ou médico

## Bloco 5: relógio (PR 59)

- [ ] *Development build*, permissões e leitura por Samsung Health Data SDK e Health Connect
- [ ] Passos, sono, atividade e Energy Score, com origem e sem duplicar
- [ ] Calorias do relógio durante o treino ao vivo
- [ ] Validar no aparelho, comparando com o Samsung Health

## Bloco 6: versão final

- [ ] Revisão visual, assinatura própria e APK final
- [ ] No aparelho: login, Hevy real, desmarcar alimento, troca, avaliação e tamanho das letras

## Ideias do usuário para antes de abrir ao público (24/12/2026)

O usuário quer todas no app antes da abertura e deixou a ordem por conta do Claude. Várias foram ditas por voz: confirmar o detalhe ao começar cada uma.

- [x] Tela Evolução: o nome cabia mal no círculo da roda de baixo (local, 24/12/2026)
- [x] (local, 24/12/2026) Tela Hoje: macros comidos no dia e em cada refeição (proteína, carboidrato, gordura e fibras). O principal continua sendo as refeições e quanto falta
- [x] (local, 24/12/2026) Tela Hoje: água do dia, com botões para somar ml, em segundo plano
- [ ] Tema claro e escuro, trocando sozinho com o modo do celular. O escuro é o principal; o claro usa brancos, dourado e roxo. Cores em `mobile/src/theme.ts` e `userInterfaceStyle` em `app.json`
- [ ] Comparar com apps conhecidos do nicho, como o MacroFactor, e trazer o que for útil
- [x] Métodos de treinadores: a pessoa ensina o método, a IA resume, compara com a base de estudos e usa em treinos, dietas e respostas, sem depender de aprovação do treinador (local, 24/12/2026)
- [ ] Métodos ensinados valerem para todos os usuários: hoje ficam só na conta de quem ensinou. Depende do login por pessoa. Uso do nome na versão pública: conferir
- [x] Deslizar para o lado troca de tela, como no WhatsApp, e o destaque da barra acompanha o dedo (local, 24/12/2026; falta sentir no aparelho)
- [x] Barra de baixo flutuante com botões parados, como a do WhatsApp no Android, com os nomes; aprovada na web (24/12/2026)
- [ ] Perguntar "sim ou não" antes de copiar um dia da dieta
- [ ] **Tipos de série** (pedido em 24/12/2026): as séries **válidas** aparecem só com o número (1, 2, 3). Antes delas, dois tipos, cada um com uma explicação curta: **aquecimento**, bem leve e tranquilo, e **preparatórias**, que sobem a carga aos poucos. Escada de referência, sobre a carga habitual: aquecimento bem leve × 6; preparatórias 60% × 3, 80% × 1 e 90 a 95% × 1; depois as válidas. **Quando entra:** o primeiro exercício de cada músculo principal no dia leva aquecimento, preparatórias e válidas; os seguintes do mesmo músculo pulam o aquecimento e começam nas preparatórias. Exemplo, treino de empurrar: desenvolvimento (primeiro de ombro) completo, elevação lateral sem aquecimento, crucifixo (primeiro de peito) completo de novo. O app calcula os quilos pela última carga; sem histórico, não inventa carga. No Hevy as duas vão como aquecimento. Não contam no volume da semana, na evolução nem na nota de esforço, mas contam no tempo do treino
- [ ] Parte legal, licenças, segurança e lojas: levantamento em `docs/LANCAMENTO.md` (24/12/2026); falta executar

## Bloco 7: versão aberta a outras pessoas

Decisão do usuário em 24/12/2026: o app terá banco de treinos próprio, sem depender do Hevy, e uma área **ORBE Treinos**, com IA de treino no mesmo molde do ORBE Nutri.

**Lista de exercícios própria.** Não copiar o catálogo do Hevy: os termos de 30/11/2026 (seção 16) reservam as bases de dados dele e a seção de uso proíbe copiar ou criar derivados. Treinos e rotinas são do usuário e podem ser trazidos.

- [x] Lista aberta no app (local, 24/12/2026): Open Exercises Dataset (1.157 exercícios em inglês, com animação, passo a passo e dicas; CC BY 4.0, exige crédito). `node mobile/scripts/atualizar-exercicios.mjs` traz os novos e para se a licença mudar
- [ ] Antes de abrir ao público: confirmar com o autor a origem das animações (o repositório declara a licença, mas não conta como foram feitas) e hospedar cópia própria delas
- [x] IA de treino: objetivo, partes, foco, lugar, nível e tempo, com estudos e prática de treinador (local, 24/12/2026)
- [x] Semana inteira pela IA de treino, com caminho para quem sabe e para quem não sabe, e nota de esforço (RPE) em cada exercício (local, 24/12/2026)
- [x] Cuidado com o corpo ao criar treino: mobilidades por problema, sinais de alerta e parada quando piora (local, 24/12/2026)
- [ ] Revisão das sequências de cuidado por um fisioterapeuta antes de abrir o app para outras pessoas
- [ ] **Cuidado com o corpo desligado na versão pública** até definir com a Anvisa: montar treino a partir de dor é tratado como dispositivo médico (ver `docs/LANCAMENTO.md`)
- [ ] **Meta de gordura para mulheres:** o site só oferece de 10 a 12%, baixo demais para elas. O app já não mostra previsão nesse caso; falta definir faixas seguras com um profissional e corrigir também o site
- [ ] **"Como fazer" em português** (pedido de novo em 24/12/2026, prioridade depois das PRs): traduzir passos e dicas; os nomes ficam em inglês. A fonte só tem inglês e chinês (conferido na versão 0.2.0): são 1.157 exercícios, cerca de 76 mil palavras de passos e 32 mil de dicas. Guardar a tradução em arquivo próprio, por id, para a atualização da lista não apagá-la; onde faltar, mostrar o inglês com aviso. A licença CC BY 4.0 permite, dizendo na tela que o texto foi traduzido
- [ ] Criar exercício no banco próprio, sem precisar do Hevy (hoje vai para a conta do Hevy, e pode partir de um da lista aberta)
- [ ] Reservas: wger (988 exercícios, 178 vídeos CC BY-SA 4, licença por item) e Free Exercise DB (domínio público, mas imagens sem licença clara: não usar)
- [ ] Ligar os exercícios do histórico do usuário aos da lista própria, sem perder treinos
- [ ] Rotinas, treinos e descanso no banco próprio; Hevy vira importação opcional, com a chave de cada um
- [ ] Login por pessoa: toda tela só abre depois de entrar, e a sessão vence ou pode ser encerrada
- [ ] Todo dado salvo leva o `owner_id` de quem salvou. O servidor tira a pessoa da sessão, nunca do que o app envia, e filtra por ela em toda leitura e gravação
- [ ] Testes com duas contas em cada rota: uma nunca lê, altera nem apaga dado da outra
- [ ] Senha nunca guardada por nós em texto: preferir um serviço de login pronto a criar um
- [ ] Ao trocar de conta no mesmo celular, a cópia local da anterior é apagada
- [ ] Consentimento, exportar e apagar conta (dados de saúde)
- [ ] ORBE Treinos: sugerir, explicar e ajustar treinos, com regras antes da IA
