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

- [ ] Usar o GET da avaliação mais recente como meta do dia (`getLatestAssessmentEnergy`), com a data dela. Avaliação incompleta não recupera GET antigo
- [ ] Metas: kcal, proteína em g/kg, carboidratos e gorduras em % (`getMacroSettings`, `balanceMacroPercentages`, `calculateMacroGramTargets`)
- [ ] Ajustar as quantidades para bater a meta, com prévia, aplicar e reverter (`buildMacroAdjustmentPreview` em `nutrition-engine.js`); alimentos prioritários
- [ ] Copiar dieta entre dias; modelos de dieta salvos
- [ ] Refeição livre e alimento zerado (exige levar as tabelas nutricionais)

## Bloco 2: treinos completos do Hevy (PR 57, repositório ORBE-Treinos)

- [ ] Histórico completo. Hoje `/api/workouts` vai até a página 5; a API oficial aceita `pageSize` de no máximo 10
- [ ] Guardar o histórico no D1, com origem, para não buscar tudo a cada vez
- [ ] Exercícios, rotinas e evolução de carga por exercício
- [ ] Decidir o que aproveitar da PR 57. Ela usa `pageSize` 20, acima do limite oficial, e nunca foi testada com a conta real

## Bloco 3: evolução e saúde

- [ ] Pontuação de nutrição e consistência de treinos (`scoring.mjs`)
- [ ] Meta, projeção e balanço calórico semanal
- [ ] Excluir avaliação
- [ ] Fotos e exames em PDF: hoje ficam fora do celular por decisão de privacidade; confirmar com o usuário

## Bloco 4: ORBE Nutri (PRs 39 a 51, 58)

- [ ] Rascunho de dieta pela avaliação mais recente, com revisão antes de aplicar
- [ ] Conversa e consulta aos PDFs da biblioteca
- [ ] Decidir onde a IA roda: o modelo atual funciona dentro do navegador e não roda no React Native

## Bloco 5: relógio (PR 59)

- [ ] *Development build*, permissões e leitura por Samsung Health Data SDK e Health Connect
- [ ] Passos, sono, atividade e Energy Score, com origem e sem duplicar
- [ ] Validar no aparelho, comparando com o Samsung Health

## Bloco 6: versão final

- [ ] Revisão visual, assinatura própria e APK final
- [ ] No aparelho: login, Hevy real, desmarcar alimento, troca, avaliação e tamanho das letras
