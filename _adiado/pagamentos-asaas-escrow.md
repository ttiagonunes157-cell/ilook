# Pagamentos "como no iFood": dinheiro em garantia até a entrega

Plano para a fase do backend. Nada disto está ligado ainda.

## Quem segura o dinheiro

Quem segura o dinheiro **não é o webhook**: é a **Conta Escrow do Asaas**. O webhook só avisa o
nosso servidor que algo aconteceu (pagamento confirmado, estorno etc.).

1. Cada loja (e cada entregador, ver decisão abaixo) tem uma **subconta** no Asaas.
2. Nas subcontas, a **Conta Escrow** fica habilitada (`POST /v3/accounts/{id}/escrow` com `enabled` e
   `daysToExpire`). Só os recebimentos depois de habilitar ficam em garantia.
3. O cliente paga uma cobrança criada pela conta do Ilook com **split** (`POST /v3/payments` com o array
   `split`): parte da loja, parte do entregador, e a comissão fica na conta principal.
4. O valor que cai na subconta fica **em garantia** (bloqueado, fora do saldo).
5. O Asaas chama o **webhook** do Ilook: `PAYMENT_CONFIRMED` / `PAYMENT_RECEIVED`.
   O servidor confere o header `asaas-access-token`, grava o `id` do evento (índice único) e, se for novo,
   muda o pedido de `AGUARDANDO_PAGAMENTO` para `PAGO`. Só então a loja vê o pedido.
6. O entregador digita o **código de 4 números** do cliente. O servidor confere e muda o pedido para `ENTREGUE`.
7. O servidor busca a garantia da cobrança (`GET` "Recuperar garantia da cobrança", que devolve o id `esc_...`)
   e **encerra a garantia** (`POST /v3/escrow/{idDaGarantia}/finish`). O valor fica disponível no saldo
   da loja e do entregador.
8. Se o pedido for **cancelado ou recusado** depois de pago: estorno ao cliente (endpoint de estorno da cobrança).
9. Rede de segurança: se o servidor falhar, a garantia expira sozinha em `daysToExpire` dias.

A regra de "o que acontece com o dinheiro em cada mudança de status" já está pronta e testada em
`packages/shared/src/pedido/estados.ts` (`efeitoFinanceiro`), e a divisão dos valores em
`packages/shared/src/pedido/financeiro.ts` (`calcularDivisao`).

## Custos a confirmar no Asaas

- A Conta Escrow tem mensalidade na conta principal e um valor por subconta habilitada (a subconta pode pagar a
  própria taxa com `isFeePayer`). Ela precisa estar disponível para a conta do Ilook.
- Cartão de crédito cai em cerca de 32 dias; antecipação tem taxa (a tela de Financeiro só simula).

## Decisão pendente: dinheiro do entregador

- **Opção A — Escrow também na subconta do entregador.** Mais simples e igual para todos, mas paga a taxa
  mensal por entregador habilitado.
- **Opção B — Parte do entregador fica na conta do Ilook** e, na entrega, o servidor transfere para ele.
  Mais barato, mas o dinheiro passa pela conta da plataforma (avaliar com contador/jurídico).

## Regras de segurança (do planejamento)

- Pagamento aprovado **só** por webhook verificado (`asaas-access-token`) e sem duplicar (id do evento único).
- Responder 200 rápido e processar o evento em fila (pg-boss).
- Nenhum dado de cartão passa ou fica no Ilook: o cartão é digitado no checkout do Asaas.
- Chaves só em variáveis de ambiente (`ASAAS_API_KEY`, `ASAAS_WEBHOOK_TOKEN`), começando no **sandbox**.
- Nada de pagamento simulado em produção. Os botões "(teste)" dos apps só existem em modo desenvolvimento.

## Referências

- Conta Escrow: https://docs.asaas.com/docs/conta-escrow-1
- Liberação dos valores em garantia: https://docs.asaas.com/docs/desbloqueio-dos-valores
- Split com Conta Escrow: https://docs.asaas.com/docs/split-para-contas-com-conta-escrow
- Webhooks e idempotência: https://docs.asaas.com/docs/como-implementar-idempotencia-em-webhooks
