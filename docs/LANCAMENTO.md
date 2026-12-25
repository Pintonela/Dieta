# Lançamento do Norbi: parte legal, licenças e segurança

Levantamento de 24/12/2026, feito pelo Claude com as fontes citadas. **Não é parecer jurídico**: os itens marcados com ⚖️ precisam de advogado antes de abrir para outras pessoas.

## 1. O que pode travar o lançamento

| Ponto | O que a fonte diz | Situação do app | Caminho sugerido |
|---|---|---|---|
| ⚖️ **Treino a partir de dor** | A Anvisa responde que software que monta exercícios com base na dor informada pelo usuário, ou que sugere parar conforme a dor, é dispositivo médico (classe II) e precisa de regularização. Treino por objetivo, sem relação com dor ou postura, é bem-estar e fica fora ([perguntas 10 e 11](https://www.gov.br/anvisa/pt-br/assuntos/noticias-anvisa/2022/software-como-dispositivo-medico-perguntas-e-respostas/perguntas-respostas-rdc-657-de-2022-v1-01-09-2022.pdf/@@download/file)) | O "Cuidado com o corpo" faz isso | Deixar desligado na versão para outras pessoas. Manter só a orientação geral de parar e procurar um profissional. O aviso na tela, sozinho, não muda o enquadramento |
| ⚖️ **Dieta feita pela IA** | O CFN diz que criar aplicativo não é privativo, mas prescrição dietética é. Recomenda nutricionista na plataforma ([guia, seção 5.2](https://cfn.org.br/wp-content/uploads/2026/11/GUIA-PARA-FISCALIZACAO-Clinicas-de-Emagracimento-e-Aplicativos-de-Nutricao_compressed.pdf)) | O app monta dieta individual | Ter um nutricionista responsável, ou lançar só com registro, contas e dieta montada pela própria pessoa |
| ⚖️ **Treino feito pela IA** | Não achei regra oficial do CONFEF sobre aplicativos | O app monta treino por objetivo | Perguntar ao CREF; de preferência, ter um profissional que revise as regras |
| **Uma pessoa só** | — | O servidor aceita um único e-mail, e a chave do Hevy é uma só | Login por pessoa e treinos sem depender do Hevy |

## 2. Dados pessoais (LGPD)

Dado de saúde é sensível ([Lei 13.709](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm), arts. 5º e 11).

- [ ] ⚖️ Política de privacidade e termos de uso, em página pública e dentro do app
- [x] Consentimento específico e destacado, com registro da data e da versão do texto (art. 11). ⚖️ O texto ainda precisa de revisão
- [ ] Dizer para onde os dados vão: Cloudflare (servidor e IA), Google Drive e Hevy, se ligados, e PubMed (só o tema). ⚖️ Conferir a transferência para fora do país (art. 33)
- [x] Ver, corrigir, exportar e apagar os dados; retirar o consentimento é apagar a conta (art. 18)
- [ ] Canal de contato e responsável pelos dados (art. 41; pode haver dispensa para empresa pequena ⚖️)
- [ ] Idade mínima. Para criança, a lei pede consentimento de um responsável (art. 14). Sugestão: primeira versão só para maiores de 18
- [ ] Plano para vazamento: a referência encontrada é avisar a ANPD e as pessoas em 3 dias úteis e guardar o registro por 5 anos (Resolução CD/ANPD 15/2024; conferir no texto oficial)

## 3. Licenças

| Item | Licença | O que falta |
|---|---|---|
| 568 bibliotecas do app | Quase todas MIT, ISC, BSD e Apache; nenhuma obriga a abrir o código do app | Tela "Licenças" com os avisos |
| Lista e animações de exercícios (Open Exercises Dataset) | CC BY 4.0, crédito já na tela | Confirmar com o autor a origem das animações; hospedar cópia própria |
| Catálogo do Hevy | Reservado pelos termos deles | Não levar para a versão pública |
| Tabela TACO (UNICAMP) | Não conferida | Verificar a condição de uso e citar a fonte |
| Dados do USDA | Não conferida aqui | Citar a fonte |
| Estudos do PubMed | Resumos podem ter direitos da editora | Mostrar resumo próprio e link, como já é feito |
| PDFs da pessoa | São dela | Nunca compartilhar entre contas |
| Métodos de treinadores | Resumos próprios de vídeos públicos e o que cada pessoa ensina na própria conta | ⚖️ Conferir o uso do nome e a cópia de trechos |
| Código do app | O repositório é público e não tem licença | Decidir: fechar o repositório ou escolher uma licença |
| Nome e mascote Norbi | — | Busca e pedido no INPI, domínio e registro de autoria do desenho |

## 4. Segurança

Já existe:
- Login antes de qualquer dado, com a pessoa tirada da sessão, e não do que o app envia
- Tabelas de dados pessoais separadas por dono; chaves só no servidor; origem dos pedidos conferida
- Cópia de segurança do Android desligada para o app; registros de erro sem dados pessoais nos pontos revistos
- Testes automáticos do servidor e do site em cada PR

Falta:
- [ ] Login para várias pessoas, com sair, recuperar acesso e sessão que vence
- [ ] Teste com duas contas em cada rota: uma nunca vê, altera ou apaga dado da outra
- [x] Apagar conta em todas as tabelas, e apagar a cópia local ao trocar de conta
- [ ] Limite de pedidos por pessoa em todas as rotas, não só na IA
- [ ] Cópia de segurança do banco, com um teste de restauração
- [ ] Proteger os dados guardados no aparelho (hoje ficam em arquivos do app, sem criptografia própria)
- [ ] Testes do app também em cada PR (hoje rodam só no computador)
- [ ] Atualizar bibliotecas com alerta: 7 no app (2 altas, 5 moderadas), em desenho de ícones e ferramentas do Expo. Sem correção em massa
- [ ] Chave de assinatura definitiva, guardada em dois lugares (o APK atual usa a de teste)

Comprovantes a guardar numa pasta **privada**: resultado dos testes, revisão de segurança feita por alguém de fora, registro de quem acessa o servidor, mapa dos dados, consentimentos aceitos, licenças e respostas da Anvisa, CRN e CREF.

## 5. Lojas

**Google Play**
- [ ] Conta de desenvolvedor. Conta pessoal nova precisa de [teste fechado com 12 pessoas por 14 dias seguidos](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en) antes de publicar. Apps de saúde "como médicos" exigem [conta de empresa](https://support.google.com/googleplay/android-developer/answer/13634885?hl=en): perguntar ao suporte se vale para o Norbi
- [ ] [Teste interno](https://support.google.com/googleplay/android-developer/answer/9845334?hl=en): até 100 pessoas convidadas. É o melhor primeiro passo
- [ ] [Declaração de app de saúde](https://support.google.com/googleplay/android-developer/answer/16679511?hl=en), política de privacidade e aviso de que não é dispositivo médico
- [ ] [Apagar a conta](https://support.google.com/googleplay/android-developer/answer/13327111?hl=en) dentro do app e também por uma página
- [ ] Botão para [denunciar resposta da IA](https://support.google.com/googleplay/android-developer/answer/13985936?hl=en)

**iPhone**: [TestFlight](https://developer.apple.com/testflight/) aceita até 100 pessoas da equipe e 10.000 de fora, com revisão da primeira versão. Exige a conta paga da Apple e um teste do app no iPhone, que ainda não foi feito.

## 6. Primeira versão sugerida

**Entra:** dieta montada pela pessoa, marcação do dia, macros e água, troca de alimentos, treino por objetivo, treino ao vivo, evolução, resumo da semana, Norbi respondendo com fontes, temas claro e escuro.

**Fica para depois:** cuidado com dor, dieta feita pela IA sem nutricionista, relógio, importação de PDFs do Drive (a permissão do Google pode exigir verificação).

**Falta para o uso ficar completo:**
1. Boas-vindas curtas: idade, objetivo, consentimento e primeira avaliação. Hoje quem não tem dados salvos pelo site não consegue começar
2. Montar a dieta do zero à mão no celular, com busca de alimentos e código de barras (hoje só a IA cria no app)
3. Conferir no celular o uso sem internet: a fila de envio existe, mas nunca foi testada em aparelho com a versão nova
4. Treinos e exercícios próprios guardados no nosso servidor
5. Lembretes de refeição, água, treino e o humor do Norbi
6. Ajuda e contato dentro do app, com aviso de erro que não leve dados de saúde

## 7. Ordem

1. Testar a versão atual no celular do dono, com dados reais
2. Login por pessoa, separação de dados, apagar e exportar conta
3. Treinos próprios, sem o Hevy, e boas-vindas
4. Privacidade, termos e consentimento, com advogado; conversa com nutricionista, fisioterapeuta e profissional de educação física
5. Teste interno com a lista inicial, de no máximo 20 pessoas (decisão de 24/12/2026). Antes, calcular o custo da IA: o limite atual é de 25 pedidos por dia por pessoa
6. Teste fechado com pelo menos 12 pessoas da mesma lista por 14 dias
7. Publicação

## 7. Teste fechado sem custo (decisão de 24/12/2026)

Orçamento baixo: sem conta paga da Apple, sem Google Play e sem advogado por enquanto. São 5 iPhones e 2 Androids, de pessoas conhecidas e maiores de 18 anos. O que está marcado com ⚖️ continua valendo antes de abrir para o público.

1. Aplicar as migrations 0006 e 0007 no D1 e publicar o Worker com a versão do navegador.
2. No painel da Cloudflare, criar o secret `ALLOWED_TESTERS` com os e-mails e incluir os mesmos e-mails na política do Access, com código de uso único por e-mail e sessão de 1 mês.
3. Cada pessoa abre o endereço, entra com o e-mail e usa “Adicionar à Tela de Início”.
4. Quem usa Android também pode receber o APK final.

O relógio não funciona pelo navegador: precisa do app instalado.
