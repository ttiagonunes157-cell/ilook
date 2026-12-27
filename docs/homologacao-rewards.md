# Homologação local do iLook Rewards

## Resultado

A API passou no typecheck. O executor do Node registrou **18 testes aprovados, nenhuma falha e nenhum teste ignorado** em cerca de 27 segundos. A contagem inclui dois testes agrupadores, 13 subtestes de Rewards e três testes de regressão do fluxo de pedidos.

A execução usou Fastify em memória, migrações sobre PGlite temporário e o cliente fictício do próprio projeto. Os testes assinaram notificações localmente com a configuração de teste da aplicação. Não houve chamadas ao Mercado Pago, transações de dinheiro, deploy ou uso de dados de clientes.

Para reproduzir, execute no Windows a partir de `apps/api`.

```powershell
npm.cmd run typecheck
.\node_modules\.bin\tsx.cmd --test --test-concurrency=1 test/rewards-integridade.test.ts test/rewards.test.ts test/fluxo.test.ts
```

## Evidências e correções

| Área | Resultado observado |
| --- | --- |
| Confirmação financeira | Notificação sem assinatura retorna 401. Valor ou moeda divergente mantém o pedido aguardando pagamento. Pix e cartão confirmados não liberam pontos antes da entrega. O serviço exige data de pagamento e identificador do provedor. |
| Cancelamento e recusa | O cancelamento anterior ao pagamento e a recusa após pagamento não geram pontos. O cupom volta a ficar disponível. Um pagamento tardio cria um único pedido de estorno, inclusive após reenvio. |
| Repetição | Dois envios simultâneos da mesma configuração ativa devolvem o mesmo ID de campanha. Entregas com lançamentos prévios não são recalculadas depois que mudam regras ou vínculos de equipe. Campanhas distintas continuam cumulativas. |
| Contestações | Uma cobrança sem vínculo com o pedido não suspende seu saldo. O aviso genérico atrasado não reabre uma decisão detalhada. Uma segunda decisão favorável não libera valor cancelado por outra decisão desfavorável. O estado de um repasse já enviado é preservado ao resolver a disputa. |
| Pós-venda | Duas solicitações concorrentes geram 201 e 409. O índice do banco resolve a concorrência. Devolução em análise suspende pontos. A rejeição restabelece a elegibilidade. A conclusão reverte o crédito da compra e da indicação. |
| Estorno | O estorno parcial suspende os pontos para análise. O integral produz uma contrapartida única. O reenvio do mesmo webhook é reconhecido como duplicado. |
| Permissões | Consulta anônima bloqueada. Conta comum não altera campanhas. O lojista não consulta o painel administrativo. A troca do ID por parâmetro não revela extratos alheios. Um membro da equipe não recebe indicação por venda da própria loja. |
| Benefícios e indicadores | Loja fictícia ou fora do programa não concede cupom. Desconto e multiplicador seguem os dados do servidor. O painel distingue pontos em análise e deixa de contar descontos de pedidos com contestação perdida. |
| Expiração e exclusão | Repetir a rotina mantém uma única baixa por crédito. A exclusão remove o convite e encerra os pontos, conservando o histórico técnico. |

O novo arquivo `apps/api/test/rewards-integridade.test.ts` também verifica diretamente as tabelas ao final dos cenários. Não encontrou movimento repetido por pedido, campanha e tipo. Nenhum movimento estava ligado a pedido de ativação, sem entrega, sem data de pagamento ou sem ID do provedor.

As correções ficam em `apps/api/src/servicos/rewards.ts`, `apps/api/src/rotas/rewards.ts`, `apps/api/src/servicos/extras.ts` e no tratamento de contestações de `apps/api/src/servicos/pedidos.ts`. Não foi necessário alterar esquema, aplicativo, dependências, regras de comissão ou taxas.

## Limites e próximas validações

- A concorrência local exercita duas solicitações simultâneas. PGlite não reproduz integralmente a concorrência de múltiplas conexões PostgreSQL. Validar bloqueios de linha e limites de campanha com conexões independentes no banco de homologação autorizado.
- A proteção do cadastro repetido compara nome e parâmetros de uma campanha ativa. Uma campanha com nome ou regras diferentes é considerada distinta e pode acumular pontos. Revisar as combinações antes da ativação.
- A notificação parcial sinaliza análise e não define o valor líquido da compra. Falta uma regra comercial aprovada para ajustes proporcionais. Cashback permanece desativado.
- O teste de repasse em processamento usa apenas um estado local do banco. A execução não comprova transferências, webhooks reais, atuação do provedor ou o comportamento dos aplicativos em aparelhos físicos.
- Para homologação externa, confirmar com contas de teste autorizadas a vinculação entre ID da cobrança, pedido, assinatura da notificação e decisão da contestação. Conferir extrato, cupom e painel antes e depois da entrega, da devolução e da liberação dos pontos.
