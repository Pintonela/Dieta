# Se uma publicação der errado

Uma pessoa não consegue abrir, salvar ou entrar depois de uma versão nova? Volte primeiro, investigue depois.

1. **Antes de publicar:** anote o commit da `main` que está no ar (`git rev-parse origin/main`).
2. **Site e servidor:** no painel da Cloudflare, abra Workers, `dieta-hevy-proxy`, Deployments, e escolha "Rollback" na versão anterior. Vale em segundos.
3. **App Android:** o mesmo painel, em `norbi-arquivos`, não basta. O app só aceita uma atualização mais nova que a dele. Reverta o commit na `main` pelo botão "Revert" do PR: a publicação automática refaz a versão antiga com data e identidade novas. Cada celular volta na segunda vez que abrir o app. **Nunca reverta o PR que trocou `mobile/scripts/atualizacao.mjs`:** com o gerador antigo, a versão antiga sai com a identidade repetida e o celular fica preso na versão com defeito. Por isso, aquele PR é publicado antes e sozinho. Ensaiado em Android virtual em 26/12/2026: versão A, versão B e de volta à A, com a identidade nova posta à mão no ensaio.
4. **Banco de dados:** uma migração não volta junto. Por isso, toda migração só acrescenta: tabela ou coluna nova, sem apagar nada. Para perda de dados, o D1 tem o Time Travel, que volta até 30 dias (7 no plano grátis).
5. **Confira:** abra o site, marque um alimento e veja a data da versão em Mais, no Android.

Para descobrir a causa: Workers, `dieta-hevy-proxy`, Logs. Procure por `database_failed`, `help_failed` e `history_failed`. Os pedidos de ajuda trazem a publicação em uso, o que falta enviar e a última falha.
