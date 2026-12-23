# ORBE Saúde — Auditoria inicial de custo dos agentes de IA

**Data:** 23/12/2026  
**Escopo:** código atualmente em `main`, antes da integração desta branch.

## Inventário encontrado

### ORBE Nutri

- Usa Transformers.js no navegador com Qwen2.5-0.5B como padrão e Qwen2.5-1.5B como opção.
- A inferência é local; o fluxo de conversa informa que não usa API paga para gerar respostas.
- O modelo é carregado sob demanda, reutilizado pela sessão e configurado para usar cache do navegador.
- Em aparelhos limitados, o modelo maior é desabilitado e o runtime usa WASM; em aparelhos compatíveis, tenta WebGPU com fallback.
- O contexto de conversa é limitado a quatro mensagens; perguntas têm limite de 3.000 caracteres; trechos da biblioteca ficam limitados a 4.200 caracteres.
- Respostas informativas usam até 180 tokens novos; criação de dieta usa até 700 tokens novos e pode fazer uma única tentativa corretiva, também limitada a 700 pelo teto de geração.
- A criação de dieta consulta três pesquisas internas na biblioteca e uma pesquisa gratuita no Europe PMC, em paralelo. Os resultados são filtrados e reduzidos antes de entrar no prompt.
- O primeiro download do modelo pode ser grande e usa armazenamento/cache do navegador; isso é custo de transferência e armazenamento do dispositivo, não custo de inferência em API paga.

### ORBE Auditor

- É o agente de IA pago identificado no fluxo de desenvolvimento: usa a OpenAI Responses API para revisar o diff de uma PR.
- O fluxo já define `store: false` e raciocínio de baixa intensidade.
- Antes desta otimização, o limite de saída estava em 25.000 tokens e o schema não limitava a quantidade de achados.
- O diff tem limite de 90.000 caracteres; o auditor é executado nos eventos de PR definidos no workflow.
- A resposta da API não era usada para registrar métricas de tokens, então não havia visibilidade suficiente do consumo real.

## Otimizações aplicadas nesta branch

1. **Cache de recuperação da biblioteca:** resultados repetidos ficam apenas em memória por 5 minutos.
2. **Cache de pesquisa científica:** resultados por objetivo ficam em memória por 12 horas.
3. **Cache limitado:** cada cache mantém no máximo 32 consultas, removendo a entrada mais antiga quando necessário.
4. **Privacidade:** os caches são voláteis e não gravam consultas ou trechos privados em `localStorage` ou armazenamento persistente.
5. **Auditor com saída limitada:** limite máximo de saída reduzido de 25.000 para 6.000 tokens e schema limitado a 10 achados.
6. **Medição:** o auditor passa a registrar tokens de entrada, saída e total retornados pela API, no log da execução e no resumo do check da PR.
7. **Sem perda de validação determinística:** os testes, o gate de segurança e o CodeQL continuam independentes da aprovação semântica da IA.

## Diretrizes permanentes

- Não criar agentes permanentes sem tarefa recorrente que justifique seu custo.
- Resolver tarefas determinísticas com código, SQL e regras antes de chamar IA.
- Preferir modelos locais/pequenos quando a qualidade for suficiente.
- Escalar para modelos maiores somente quando a tarefa exigir.
- Enviar somente os dados necessários; não reenviar histórico integral.
- Cachear resultados externos com TTL adequado e limite de memória.
- Medir custo, tokens, latência, falhas e utilidade antes de trocar modelos.
- Manter agentes de UI e motion sob demanda, compartilhando design tokens e componentes.
- O auditor de código deve continuar independente e bloqueante; reduzir custo não pode remover verificações críticas.

## Próxima etapa de medição

Após a próxima execução bem-sucedida do ORBE Auditor, comparar tokens de entrada/saída e tempo de execução com execuções anteriores, quando houver dados comparáveis. Só então decidir se é seguro reduzir ainda mais o modelo, o contexto ou o número de chamadas.
