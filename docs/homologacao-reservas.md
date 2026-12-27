# Homologação de reservas, estoque e checkout

## Resultado da rodada local

A API recebeu requisições HTTP locais com `Fastify.inject`. O banco foi um PostgreSQL embutido em memória, via PGlite, com as migrações do projeto. Os testes usaram apenas contas de teste, o cliente fictício de pagamentos e mapas locais. Nenhum teste movimentou dinheiro, acionou transportadora ou chamou uma API externa.

| Verificação em `apps/api` | Resultado observado |
| --- | --- |
| `npm.cmd run typecheck` | Concluído sem erros |
| `.\node_modules\.bin\tsx.cmd --test test/reservas.test.ts` | 2 testes aprovados |
| `.\node_modules\.bin\tsx.cmd --test test/reservas-estoque.test.ts` | 3 testes aprovados |
| `.\node_modules\.bin\tsx.cmd --test --test-concurrency=1 test/importacao.test.ts test/frete.test.ts test/fluxo.test.ts test/feed.test.ts` | 9 aprovados e 1 ignorado porque o processo não encontrou FFmpeg |

Nesta execução, o caso ignorado foi o de mídia real, estoque, moderação, métricas, autorização e venda pelo Feed. Os testes de intervalos de vídeo e ativação de recursos passaram. O cenário de venda direta foi exercitado, mas essa execução específica não comprova a compra pelo Feed.

## O que os testes conferem

| Cenário | Critério observado |
| --- | --- |
| Última peça em disputa entre reserva e checkout | Só uma operação vence. O saldo chega a zero e retorna a um no cancelamento. |
| Duas linhas do mesmo SKU excedem o saldo total | A transação desfaz ambas as baixas e o pedido. |
| Mudança da grade, do controle ou da origem do saldo durante o cálculo do frete | O checkout recusa a seleção desatualizada antes da cobrança. |
| Solicitações repetidas | O mesmo pedido de reserva retorna o mesmo identificador. Uma alteração de cor com a mesma chave é recusada. |
| Última vaga do horário | Só uma das duas requisições concorrentes obtém a vaga. |
| Fechamento simultâneo por cancelamento e duas rotinas | Uma única devolução de estoque e um único evento de encerramento. |
| Alteração em lote de peça reservada | A importação falha integralmente, inclusive para outra linha nova no mesmo lote. |
| Reagendamento | Não há nova baixa. A última unidade continua elegível para o titular, mas uma opção removida, pausa manual ou código bloqueado impedem reagendar. |
| Pausa manual | O produto continua oculto após a devolução. Não é possível ativar uma peça sem saldo. |
| QR e código | QR de outra reserva, validação precoce, código incorreto, reuso e sexta tentativa são recusados. A reserva validada permite registrar a venda ou devolver a unidade. |
| Desligamento do recurso | Novas reservas ficam bloqueadas. É possível consultar, cancelar e concluir as existentes. |

## Correções de consistência

O checkout trava produtos por identificador e confere novamente a variação e o controle de estoque após o cálculo do frete. A importação em lote usa a mesma ordem. Na reserva, as linhas da loja e do cliente usam `FOR NO KEY UPDATE` para serializar o consumo de vagas e limites sem disputar a trava de integridade referencial do pedido. Atualizar um produto e decidir se ele deve reaparecer após reposição agora ocorrem na mesma transação. Ao trocar o saldo por opção por saldo total, o mapa antigo é limpo.

## Validação que ainda exige ambiente separado

Não foram encontrados `postgres`, `initdb`, `pg_ctl`, `psql`, Docker ou Podman no PATH nem instalação do PostgreSQL nas pastas usuais e registros de instalação verificados. Não se instalou nem se iniciou um serviço. O PGlite serializa as transações em uma conexão. As disputas via `Promise.all` testam os resultados de requisições concorrentes, mas não demonstram o comportamento de duas conexões PostgreSQL independentes.

Antes de liberar a operação para lojas reais, use uma instância descartável de PostgreSQL, separada da homologação compartilhada e da produção, com banco vazio e acesso restrito. Aplique as migrações e rode duas conexões independentes com as mesmas regras de estoque e perfis de teste.

1. Cadastre duas peças com uma unidade por opção. Em paralelo, confirme uma reserva e um pedido para a mesma unidade. Alterne qual operação começa primeiro.
2. Envie dois carrinhos com as mesmas peças em ordem inversa. Repita a disputa com uma importação em ordem inversa, sem concluir pagamentos.
3. Cancele enquanto duas rotinas tentam vencer a mesma reserva já fora do prazo. Confira o histórico, o saldo e a disponibilidade.
4. Refaça a sequência sob atraso de rede e com reenvio da mesma chave. Observe esperas por trava e erros SQL. Registre o total de tentativas, os tempos e o número de falhas.
5. Reprove diante de estoque negativo, duas baixas da última peça, duplicação de devolução, cobrança para um pedido recusado, travamento, erro de servidor ou acesso cruzado. Verifique se o saldo inicial equivale ao saldo final mais unidades retidas ou vendidas, descontando reposições intencionais.

Permanecem pendentes a leitura óptica do QR em aparelho, a medição dos tempos no dispositivo e a entrega efetiva de alertas por push. Veja [as regras de reservas](reservas.md) e [o roteiro de teste fechado](teste-fechado-divinopolis.md).
