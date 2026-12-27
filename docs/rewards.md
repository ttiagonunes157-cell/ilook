# iLook Rewards

O programa é promocional. Pontos disponíveis determinam o nível e liberam cupons. Não há conversão em reais, abatimento direto por pontos, transferência, saque ou custódia.

## Ativação gradual

1. Use uma base de homologação vazia e aplique as migrações normais da API. A migração `021_rewards.sql` cria as estruturas e os quatro níveis, sem criar contas, campanhas, cupons ou lojas fictícias.
2. Defina `ILOOK_REWARDS=1` na API para habilitar. O padrão fora de testes é desligado. O app consulta `GET /recursos` na inicialização e ao voltar ao primeiro plano. Não há chave adicional no app.
3. Em **Administração → Gerenciar iLook Rewards → Níveis**, revise os marcos iniciais de 0, 100, 500 e 1.000 pontos para Bronze, Silver, Gold e Black. São parâmetros iniciais ajustáveis. Todos começam com multiplicador 1×. Bronze sempre começa em zero.
4. Em **Lojas**, procure uma loja aprovada com autorização de participação e inclua-a. O lojista cria o cupom no painel habitual. Em **Benefícios**, selecione o nível mínimo e torne o código exclusivo. A loja patrocina esse desconto sobre os produtos. A equipe administrativa não altera valores, limites de uso ou a validade definidos pela loja.
5. Em **Nova campanha**, escolha evento, alcance, pontos, valor mínimo dos produtos após descontos em centavos, limites, prazo de liberação, validade e duração. Campanhas entram em vigor ao salvar. Nenhum crédito é concedido sem campanha ativa. Em **Campanhas**, pause ou retome. Para mudar a regra de uma campanha, pause a antiga e crie uma nova.
6. Em **Perfil → iLook Rewards**, confira o saldo, o extrato, os níveis, campanhas e lojas. No checkout de uma loja parceira, um único cupom elegível pode ser selecionado e validado no servidor. Não há alteração de preços, estoque ou comissões pelo app.

Para suspender, desative `ILOOK_REWARDS` e reinicie a API. Rotas e novos créditos ficam desativados, os cupons exclusivos continuam protegidos e a rotina de liberação é pausada. Estornos e exclusão de conta permanecem operacionais. Ao reativar, os vencimentos respeitam as datas originais.

## Regras, dados e controles

- O gatilho é a transição para `ENTREGUE` com pagamento registrado. Compras originadas do Feed usam esse mesmo fluxo. Pedidos de ativação da loja, compras sem valor de produtos e compras na própria loja, inclusive de membros da equipe, não pontuam.
- As campanhas são cumulativas. Cada uma considera o valor líquido dos produtos e o instante de conclusão. Podem premiar uma compra, primeira compra, promoção por período, compra em loja participante, meta de número de compras ou indicação. Uma condição de loja específica filtra o pedido que gera o evento. O histórico de compras para a meta é geral. O multiplicador do beneficiário é o anterior à concessão, arredondando o resultado para baixo.
- O convite é um código aleatório de uso anterior ao primeiro pedido. Somente contas anteriores à conta convidada podem indicar. O indicador recebe o bônus pela primeira compra elegível do convidado. O painel assinala tentativas recusadas e compras próprias para revisão. O limite de tentativas por conta é de cinco em quinze minutos, por processo da API.
- O lançamento conserva identificadores, origem, campanha, valor, motivo, tipo, status, chave única e datas. O banco limita a um crédito por combinação de campanha e pedido. As campanhas são travadas em ordem durante a entrega para serializar seus limites. Os limites contabilizam inclusive recompensas já encerradas.
- A rotina `rotinaRewards` roda a cada minuto em lotes de até 200 créditos. A leitura do perfil também reconcilia a conta. A consulta do saldo desconsidera vencidos e suspende créditos de pedidos em contestação ou com devolução aberta. Uma contestação desfavorável, devolução concluída, cancelamento ou estorno integral confirmado pelo provedor gera contrapartida. Isso não ordena reembolso nem inicia transferência.
- A exclusão de conta encerra créditos, remove o código de convite e desfaz os vínculos. Movimentos e auditoria preservam os identificadores técnicos do fluxo de compras. Definir política de retenção e atualizar informações de privacidade antes de produção.
- O painel contabiliza pontos ativos e descontos de cupons Rewards nas compras entregues. O valor representa descontos concedidos, não um saldo financeiro nem um demonstrativo contábil. Histórico do consumidor limitado aos últimos 50 movimentos, painel aos últimos 100 movimentos e eventos. Consultas de loja no painel aceitam filtro de nome.

## Contratos

| Método e caminho | Acesso | Uso |
| --- | --- | --- |
| `GET /rewards` | Conta autenticada | Extrato, elegibilidade, saldo, indicações e campanhas da própria conta |
| `GET /rewards/beneficios/:lojaId` | Conta autenticada | Cupons do checkout |
| `POST /rewards/indicacao` | Conta autenticada | Registrar `codigo` sem enviar ID de beneficiário |
| `GET /admin/rewards?loja=` | Administrador | Consultar campanhas, parceiros, benefícios, resultados e histórico |
| `PUT /admin/rewards/lojas` | Administrador | `lojaId` e `ativa` |
| `PUT /admin/rewards/niveis` | Administrador | `ordem`, `minimo` e `multiplicadorBps` |
| `PUT /admin/rewards/campanhas` | Administrador | Configuração de nova campanha ou `id` e `ativa` |
| `PUT /admin/rewards/beneficios` | Administrador | `cupomId`, `nivel` e `ativo` |

## Limites de lançamento

- Um evento com detalhe `partially_refunded` suspende pontos e sinaliza revisão administrativa. Sem o valor líquido, o programa não recalcula a pontuação por estimativa. Um estorno integral posterior conclui a reversão. É preciso definir como aprovar ajustes parciais antes de produção.

- O cashback está desligado em `config.recursos.cashback` e a tabela impede ativação. Há estrutura para produtos elegíveis, financiador, percentual, limites e prazos. Não há motor financeiro. Definir regras de estornos parciais, fraude e contabilização com avaliação jurídica, financeira e técnica antes de qualquer mudança.
- O acesso antecipado pode ser feito com cupons exclusivos por nível e prazo. A abertura antecipada de catálogo e frete subsidiado dependem de política comercial e financiamento do programa. Não se alterou o cálculo do frete.
- O programa usa API e PostgreSQL existentes, sem dependências adicionais, provedor externo ou tarifa por ponto. Monitorar espaço, conexões, duração das transações, rotina de manutenção e custo dos descontos. Estimar despesas com o volume de compras e as campanhas aprovadas. Antes de escalar, testar concorrência em PostgreSQL remoto e calibrar limites compartilhados entre instâncias.
- Ainda é necessário testar em aparelhos Android e iOS reais, conexão instável e ambiente de homologação autorizado. Nenhum teste local requer cobrança real.

## Verificação local

Em `apps/api`, execute `.\node_modules\.bin\tsx.cmd --test test/rewards.test.ts` no Windows e `npm run typecheck`. Execute também `npm run typecheck` em `apps/ilook`. A suíte usa banco PGlite em memória e cliente de pagamentos de teste. Cobre autenticação, permissões, indicação, duplicidade, conclusão, cupons, multiplicador, meta, devolução, expiração e remoção de convite.
