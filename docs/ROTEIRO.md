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
- [x] Criar rotina pelo app: o Norbi monta e guarda no aparelho. Não vai para o Hevy, que sairá do app (decisão de 24/12/2026)
- [x] Decidir o que aproveitar da PR 57. Ela usa `pageSize` 20, acima do limite oficial, e nunca foi testada com a conta real

## Bloco 3: evolução e saúde

- [x] Pontuação de nutrição (`scoring.mjs`), só com o dia inteiro registrado
- [x] Consistência de treinos, no Resumo da semana
- [x] Meta, projeção e balanço calórico semanal
- [x] Excluir avaliação
- [x] Exames de sangue no celular (decisão de 26/12/2026): só leitura, em um link discreto de Conta e dados. Falta incluir exames pelo app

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

- [ ] **Qualquer relógio, não só Samsung** (pedido em 24/12/2026): no Android, ler do **Health Connect**, onde Samsung Health, Mi Fitness (Xiaomi), Garmin e Google Health (Fitbit) gravam. No iPhone, ler do app **Saúde** da Apple (HealthKit), o que exige uma versão do Norbi para iPhone. O que chega muda com a marca e o modelo: mostrar só o que existe. Samsung Health Data SDK fica como extra, se faltar algo no Health Connect
- [ ] Leitura pelo Health Connect: código, permissões e telas prontos em 25/12/2026; falta o teste em celular de verdade. Samsung Health Data SDK só se faltar algo
- [ ] Passos, sono e gasto ativo: prontos no código, com a soma do próprio Health Connect, que não conta duas vezes. Energy Score não existe no Health Connect
- [ ] (feito no código, falta o celular) **Passos na tela de cardio** (pedido em 25/12/2026): passos do dia e média da semana, lidos do relógio, no cartão de cardio de “Volume da semana”. Faixa de referência: 8 a 10 mil por dia até 59 anos e 6 a 8 mil a partir de 60 (Paluch 2022, PubMed 35247352); revisão de 2025 já vê boa parte do ganho perto de 7 mil (PubMed 40713949). Não atribuir à OMS: a recomendação dela é em minutos por semana. Sem relógio, mostrar ausente, e não zero.
- [x] (falta o celular) Energia do dia no começo do treino, com a dica do app (26/12/2026)
- [ ] **Começar o treino no relógio junto com o do app** (pedido em 26/12/2026): o Health Connect só lê e grava dados, não liga o relógio. Pede um app próprio do Norbi no relógio (Wear OS), com instalação à parte. Etapa própria, depois do teste de 14 dias. Outras marcas (Garmin, Xiaomi) não abrem isso da mesma forma.
- [ ] **Gasto do relógio na meta calórica** (pedido em 26/12/2026): hoje a meta usa o gasto real, por peso e comida; o relógio aparece ao lado, sem mudar a dieta, porque costuma errar o gasto do exercício. Avaliar depois de semanas de dados reais.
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
- [x] Tema claro e escuro, trocando sozinho com o modo do celular (24/12/2026). As duas paletas ficam em `mobile/src/theme.ts`; telas usam `useColors()` e folhas de estilo `themed((colors) => ({ ... }))`. Falta ver no aparelho
- [x] Comparar com apps conhecidos do nicho (24/12/2026): MacroFactor, Hevy, RP Hypertrophy, Yazio, Cronometer. Resultado na seção “Ideias da comparação”. No som do fim do descanso, a fala do Norbi e a gravação própria foram descartadas pelo usuário: fica um aviso curto, uma vez, e só a vibração continua
- [x] Métodos de treinadores: a pessoa ensina o método, a IA resume, compara com a base de estudos e usa em treinos, dietas e respostas, sem depender de aprovação do treinador (local, 24/12/2026)
- [ ] Métodos ensinados valerem para todos os usuários: hoje ficam só na conta de quem ensinou. Depende do login por pessoa. Uso do nome na versão pública: conferir
- [x] Deslizar para o lado troca de tela, como no WhatsApp, e o destaque da barra acompanha o dedo (local, 24/12/2026; falta sentir no aparelho)
- [x] Barra de baixo flutuante com botões parados, como a do WhatsApp no Android, com os nomes; aprovada na web (24/12/2026)
- [x] Perguntar "sim ou não" antes de copiar um dia da dieta (local, 24/12/2026)
- [x] Fim do descanso como despertador (pedido em 24/12/2026): aviso próprio, curto como uma notificação, que toca uma vez (`mobile/scripts/gerar-som.mjs`) e vibração até tocar em "Parar", em qualquer tela do app (local; falta sentir no celular; com a tela bloqueada, só com notificação no APK)
- [x] **Mais referências de treinadores para dieta e treino** (pedido em 24/12/2026): Lucas Fiuza, Coach Tchellow, Samuel Meller e Vitor Bizzo. Nove ideias tiradas de oito vídeos públicos, com palavras nossas e conferidas no PubMed (local; falta PR e a IA real)
- [x] **Tipos de série** (local, 24/12/2026; visto na web, falta PR e celular). Músculo pequeno depois de um grande vai direto às válidas; com menos de 60 minutos, só a preparatória de 80%; rotina do Hevy ganha as séries por botão: as séries **válidas** aparecem só com o número (1, 2, 3). Antes delas, dois tipos, cada um com uma explicação curta: **aquecimento**, bem leve e tranquilo, e **preparatórias**, que sobem a carga aos poucos. Escada de referência, sobre a carga habitual: aquecimento bem leve × 6; preparatórias 60% × 3, 80% × 1 e 90 a 95% × 1; depois as válidas. **Quando entra:** o primeiro exercício de cada músculo principal no dia leva aquecimento, preparatórias e válidas; os seguintes do mesmo músculo pulam o aquecimento e começam nas preparatórias. Exemplo, treino de empurrar: desenvolvimento (primeiro de ombro) completo, elevação lateral sem aquecimento, crucifixo (primeiro de peito) completo de novo. O app calcula os quilos pela última carga; sem histórico, não inventa carga. No Hevy as duas vão como aquecimento. Não contam no volume da semana, na evolução nem na nota de esforço, mas contam no tempo do treino
- [ ] Parte legal, licenças, segurança e lojas: levantamento em `docs/LANCAMENTO.md` (24/12/2026); falta executar

## Ideias da comparação com outros apps (24/12/2026)

As seis primeiras foram aprovadas e feitas em 24/12/2026 (vistas na web com dados inventados, falta o celular). As outras esperam escolha:

- [x] **Comi algo fora do plano**: buscar um alimento na tabela e somar ao dia. Hoje o app e o site só trocam ou mudam a quantidade do que já está na dieta; todos os apps comparados permitem
- [x] **Guardar o que foi comido em cada dia**: hoje a marcação vale para o dia da semana, e a da semana anterior é substituída. Sem esse histórico não há gasto real nem comparação de meses
- [x] **Peso rápido e linha de tendência** (MacroFactor): anotar só o peso, em poucos segundos, sem abrir uma avaliação. A linha suaviza a oscilação de água. Não conta como avaliação física
- [x] **Gasto real aprendido** (MacroFactor): dieta registrada menos a energia da mudança de peso. Só com dias inteiros registrados; o MacroFactor pausa com mais de 3 dias sem registro em 7. Mostrar como estimativa, ao lado do GET da avaliação, e perguntar antes de mudar a dieta. Depende do histórico diário e do peso rápido; a janela usada pelo MacroFactor é de 21 dias
- [x] **Carga sugerida para a próxima vez** (MacroFactor Workouts): por regra, com as repetições, o esforço já anotado e o salto de peso do aparelho. Mantém, sobe ou reduz, sempre dizendo o motivo
- [x] **Novo recorde** no treino ao vivo (Hevy), com o Norbi comemorando
- [x] **Séries por músculo na semana** (`volume.tsx`; local, 24/12/2026)
- [x] **Semana leve** (`light-week.ts`, `semana-leve.tsx`): pergunta o motivo antes, sugere e a pessoa decide. Piso de 6 séries por músculo, crescer de 10 a 20
- [ ] **Semana leve com o relógio** (pedido em 24/12/2026): usar sono, passos, gasto do dia e a pontuação de energia, olhando várias semanas, como mais um sinal. Depende do app instalado com acesso aos dados de saúde
- [x] **Foto do prato** em “Comi algo”: a IA diz o que vê e as gramas; as calorias vêm da tabela; a pessoa confere. Falta testar com a IA real
- [x] **Código de barras** (Open Food Facts, ODbL): digitando funciona; falta testar a câmera no celular
- Fora, por decisão do usuário em 24/12/2026: superset, widget e calculadora de anilhas
- [ ] **Código de barras** com a Open Food Facts: licença ODbL (citar a fonte; não misturar com a nossa tabela, por causa do compartilhamento pela mesma licença). Conferir antes a cobertura de produtos brasileiros. Exige câmera
- [ ] **Semana leve** quando o rendimento cai (RP Hypertrophy): sugerir, nunca impor

Para depois: calculadora de anilhas, exercícios em dupla (superset), widget na tela inicial. Fora: foto do prato com calorias por IA (erra a porção e custa por uso), rede social e jejum como destaque.

## Conversa com o Norbi dentro do app (decisão de 24/12/2026)

A pessoa escreve para o Norbi no próprio app, em vez do WhatsApp. O botão flutuante é a entrada. Os itens marcados estão só locais (24/12/2026), vistos na web com dados inventados; falta o celular e a IA real. Ordem de trabalho:

- [x] **Botão flutuante vira conversa**: tocar no Norbi abre o campo de escrever, com atalhos grandes (Comi algo, Trocar alimento, Montar treino, Tirar dúvida). O que ele já mostra hoje (humor e dica da tela) continua
- [x] **Registrar comida escrevendo**: "comi três pães de queijo" vira um rascunho com alimento, quantidade e calorias da nossa tabela. Regras e busca primeiro; a IA só entra para entender a frase e nunca inventa calorias. Alimento que não está na tabela é perguntado
- [x] **Confirmar antes de gravar**: todo pedido que muda a dieta ou o treino mostra o que vai mudar, com os botões Confirmar e Corrigir, e pode ser desfeito
- [x] **Troca na dieta pela conversa**: "não tenho frango, o que uso?" usa as trocas por regra que já existem e aplica no dia
- [x] **Perguntas sobre os próprios dados**: "quanto falta de proteína hoje?", "qual foi minha última carga no supino?", respondidas por código, sem gastar IA
- [x] **Dúvidas gerais** seguem para o ORBE Nutri que já existe, com estudos e fontes
- [x] **Treino pela conversa**: "monta um treino de peito de 45 minutos na academia" já chega preenchido e só pergunta o que falta (o cuidado com o corpo nunca é pulado); "trocar o supino" acha o exercício no treino aberto, nas rotinas e nos treinos montados
- [x] **Limite diário**: a conversa não mostra quantas respostas de IA restam (decisão do usuário, 24/12/2026); só avisa quando acaba, e os atalhos e as regras continuam funcionando
- [ ] Mostrar o uso da IA em uma página do app, fora da conversa (o usuário vai definir como)
- [ ] Modelo de IA mais barato para frases simples
- [ ] Falar em vez de escrever, usando o teclado de voz do próprio celular

WhatsApp fica para depois, só se as pessoas pedirem: seria outra porta para o mesmo Norbi. Conferir preço e regras da Meta nessa hora, e nunca usar solução não oficial.

## História do Norbi: o panda guerreiro (decisão de 24/12/2026)

**Desde 26/12/2026 (decisão do dono), o Norbi é um panda-laranja: a cabeça é a própria laranja, com duas folhas, faixa e capa. A juba de mico-leão saiu.** Antes: o mascote passou a ser um panda guerreiro original, com juba de mico-leão-dourado e, desde 25/12/2026, faixa e capa de guerreiro no lugar do casco de tatu. O panda é gosto pessoal do usuário; os outros dois são os animais da ideia de saúde e força. Desenho em `docs/icone/`. Não copiar nem lembrar personagens de filmes.

- [x] Desenho aprovado pelo usuário, em quatro fases
- [x] Ícone do app e mascote das telas trocados, com os humores refeitos (local)
- [x] Ofensiva: dias seguidos com dieta ou treino; com 3 ou mais, o Norbi pega fogo (local)
- [x] Boas-vindas no primeiro acesso, com a história do Norbi e o porquê dos três bichos; depois fica em Mais (local)
- [x] Aba Mais só com a história, a fase e a versão; conta, backup e remoção ficam em "Conta e dados" (local)
- [x] Fotos na avaliação do app: tela "Minhas fotos" com antes e agora, até 4 por data, guardadas na conta da pessoa (tabela `evolution_photos`). As fotos do site aparecem só para leitura. Falta aplicar a migration 0006 no banco real, publicar e testar a câmera no celular
- [x] Fases dentro do app: avançam pela constância (treinos feitos, dieta marcada), nunca pelo peso ou pela forma do corpo da pessoa, e não voltam atrás por alguns dias parados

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
- [ ] **"Como fazer" em português, aos poucos** (decisão de 24/12/2026): não traduzir tudo de uma vez. A cada atualização do app, traduzir os exercícios mais usados desde a anterior, tirados dos treinos feitos; com mais pessoas, só a contagem por exercício, sem dizer quem fez. Os nomes ficam em inglês. Guardar a tradução em arquivo próprio, por id, para a atualização da lista não apagá-la; onde faltar, mostrar o inglês com aviso. A fonte só tem inglês e chinês (conferido na versão 0.2.0). A licença CC BY 4.0 permite, dizendo na tela que o texto foi traduzido
- [x] Criar, editar e apagar exercício no banco próprio, sem o Hevy (local, 24/12/2026; pede a migration 0007)
- [ ] Reservas: wger (988 exercícios, 178 vídeos CC BY-SA 4, licença por item) e Free Exercise DB (domínio público, mas imagens sem licença clara: não usar)
- [ ] Ligar os exercícios do histórico do usuário aos da lista própria, sem perder treinos
- [ ] **Treino independente do Hevy** (decisão de 24/12/2026: quando o Norbi der conta sozinho, o Hevy sai do app), nesta ordem:
  - [x] Treino concluído grava no banco próprio, com qualquer exercício, inclusive os da lista aberta; histórico e evolução leem as duas origens (local, 24/12/2026; visto na web com dados inventados)
  - [x] Treinos montados e rotinas guardados na nuvem, e não só no aparelho; criar e editar rotina à mão no Norbi (local, 24/12/2026; exige a migração 0005 no banco real). Treino com cuidado do corpo fica só no aparelho, porque diz onde dói
  - [ ] Trazer uma última vez histórico, rotinas e exercícios criados que são do usuário; nenhum treino se perde (o botão que traz as rotinas já existe; faltam os exercícios criados e a conferência final do histórico)
  - [ ] Evolução, recordes e carga sugerida somando o histórico trazido e os treinos novos
  - [x] Tirar do app as telas e as gravações do Hevy (local, 24/12/2026). Sobra “Trazer do Hevy”, só para o dono, para uma última cópia
- [ ] Login por pessoa: toda tela só abre depois de entrar, e a sessão vence ou pode ser encerrada
- [ ] Todo dado salvo leva o `owner_id` de quem salvou. O servidor tira a pessoa da sessão, nunca do que o app envia, e filtra por ela em toda leitura e gravação
- [ ] Testes com duas contas em cada rota: uma nunca lê, altera nem apaga dado da outra
- [ ] Senha nunca guardada por nós em texto: preferir um serviço de login pronto a criar um
- [ ] Ao trocar de conta no mesmo celular, a cópia local da anterior é apagada
- [x] Consentimento, exportar e apagar conta (dados de saúde): pronto em 25/12/2026 e publicado (PR 89)
- [ ] ORBE Treinos: sugerir, explicar e ajustar treinos, com regras antes da IA
