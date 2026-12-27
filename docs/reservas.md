# Reserve e Experimente

A loja separa uma unidade para uma visita. Reservar, reagendar, faltar e finalizar a visita não geram cobrança. O lojista registra uma venda presencial somente após receber a peça de volta ou concluir a venda na loja. A ação de compra mantém a baixa já realizada. Não cria pedido online, repasse, pontos nem pagamento no Mercado Pago.

## Ativação gradual

1. Aplique a migração aditiva `apps/api/src/banco/migracoes/018_reservas.sql` pelo fluxo normal da API em homologação. Ela cria `reservas_agendas`, `reservas_produtos`, `reservas` e `reservas_historico` com chaves, índices, integridade do código e indicação calculada de retenção ativa.
2. Habilite `ILOOK_RESERVAS=1` no servidor. Mantenha a mesma `CHAVE_DADOS` entre deploys. O app consulta `/recursos`. O servidor executa a rotina de vencimentos ao iniciar e a cada minuto. A rotina continua liberando reservas vencidas mesmo se o recurso for desativado.
3. No app principal, entre como titular de uma loja aprovada, ativada e com assinatura ativa. Em **Reservas da loja → Configurar agenda e produtos**, abra dias da semana e salve a agenda. A loja pode exigir aprovação e permitir reagendamentos. Desativar a agenda impede novos agendamentos e preserva as visitas existentes.
4. Defina estoque controlado no catálogo. Produtos sem variação usam saldo total. Havendo variações, defina saldo por opção. Em **Peças elegíveis**, associe as opções reais a tamanho e cor e salve cada peça. Sem essa associação a peça não aparece para reserva.
5. Na conta de comprador, abra uma peça elegível e escolha **Reservar para experimentar**. Selecione tamanho e cor, horário e confirme. Acompanhe a aprovação, o endereço, a localização e a validade em **Minhas reservas**. O código aparece após confirmação. Reagendar invalida o código anterior.
6. A loja pode marcar a peça como pronta e validar a presença pela câmera ou por oito dígitos. Utilize uma build com `expo-camera` e permissão de câmera para ler o QR. A opção manual atende o navegador e aparelhos sem permissão. A câmera é acionada somente ao solicitar a leitura. A validação ocorre na API.
7. A caixa de notificações exibe os avisos de ambas as contas. Para alertas externos, cada conta precisa cadastrar o aparelho via **Ativar avisos no celular**. A entrega depende do Expo Push, da configuração da build, das permissões e da conexão do aparelho. Não há PIN nos avisos.

## Como pausar e concluir as visitas

Ao reiniciar a API com `ILOOK_RESERVAS=0`, ficam indisponíveis a agenda pública, a configuração de horários e produtos, a criação de reservas e o reagendamento. Essas operações retornam HTTP 404 e a listagem informa `reagendar: false`. A pausa não modifica regras salvas, códigos nem estoque.

O cliente ainda pode consultar a reserva, apresentar seu código e cancelar antes da presença. A loja pode atender as visitas combinadas, recusar, cancelar ou registrar o desfecho, respeitando as transições e permissões normais. Se a peça já estiver com o cliente, o titular da loja precisa registrar a compra ou a devolução. O estoque continua retido até essa decisão. A consulta autenticada de pendências permite mostrar os atalhos de cada conta durante a pausa.

## Regras do piloto

- A agenda usa `America/Sao_Paulo` e exibe hoje e os próximos seis dias. O início deve ficar a mais de cinco minutos do horário atual. Cada dia aceita uma janela sem atravessar meia-noite. Duração de 15 a 120 minutos e 1 a 30 vagas simultâneas.
- A conta pode manter três reservas ativas e uma por produto. A API limita solicitações e reagendamentos. A criação é idempotente por conta e chave. As demais ações exigem a versão atual da reserva.
- Uma transação bloqueia a loja para conferir capacidade e o produto para atualizar o mesmo saldo usado pelo carrinho. A edição ou importação de estoque e opções e a exclusão do produto são bloqueadas durante a retenção. Mesmo após mudar a agenda, horários sobrepostos continuam ocupando vagas.
- O pedido de teste para ativação da loja não debita estoque. Recusá-lo não devolve nenhuma unidade, mesmo quando a primeira variação está reservada.
- `AGUARDANDO` permite aprovação, recusa, cancelamento ou reagendamento. Sem aprovação no início, muda para `EXPIRADA`. A recusa é identificada como `RECUSAR` no histórico de `CANCELADA`.
- `CONFIRMADA` pode avançar para `PRONTA`. Ambas permitem cancelamento, reagendamento antes do início e validação a partir de 15 minutos antes da visita, até o fim. Depois disso passam a `NAO_COMPARECEU`. Contrato do QR em texto ASCII `ilook:reserva:<id>:<oito dígitos>`. A API verifica titularidade da loja, referência, prazo e código cifrado. Cinco erros bloqueiam a validação. O cliente pode cancelar e criar uma nova reserva.
- `PRESENTE` invalida o código. A loja confirma `COMPRA_REALIZADA` ou `SEM_COMPRA`. Enquanto a peça estiver com o cliente, expiração automática e exclusão da conta não podem devolvê-la ao estoque.
- Cancelamento, recusa, expiração, falta e encerramento sem compra devolvem a unidade uma vez. Reagendamento preserva a retenção. O histórico registra ator, evento, estado, versão e horário. Lembretes ocorrem na última hora antes da visita e nos dez minutos finais. A rotina processa até 100 vencimentos e 100 alertas por execução. Um servidor adormecido adia a rotina, e alertas podem perder a janela.

## Contratos e testes

| Método | Caminho | Uso |
| --- | --- | --- |
| GET | `/reservas/pendencias` | Retorna os indicadores booleanos `cliente` e `loja` apenas para a conta autenticada. Considera reservas ativas, inclusive no provador. |
| GET | `/produtos/:id/reservas` | Disponibilidade. `resumo=1` retorna só elegibilidade. `reservaId` exige o cliente titular. |
| POST | `/reservas` | `produtoId`, `variacao`, `tamanho`, `cor`, `inicio` UTC e `chave` de repetição. |
| GET | `/reservas` ou `/minha-loja/reservas` | Reservas do cliente ou da loja, com histórico. `pagina` começa em 0, com 30 itens. |
| POST | `/reservas/:id/acao` ou `/minha-loja/reservas/:id/acao` | `acao`, `versao` e conforme a operação `inicio`, `qr` ou `codigo`. |
| GET, PUT | `/minha-loja/reservas/config` | Titular consulta ou atualiza regras da agenda ou `produtoId` e `opcoes` da peça. |

Em `apps/api` execute `.\node_modules\.bin\tsx.cmd --test test/reservas.test.ts` no Windows. O teste usa API completa com PGlite isolado, concorrência de requisições, replay de criação, estoque compartilhado com pedidos, bloqueios de acesso, limites de horário e de tentativas, código manual, geração e validação do conteúdo do QR, reprogramação, cancelamento, compra, devolução sem venda, alertas, faltas, expiração e exclusão de conta. Não mede o isolamento entre conexões de um cluster PostgreSQL nem substitui teste óptico em câmera física.

O teste de pausa cria três reservas, registra uma presença e reconstrói a API com a flag desligada sobre o mesmo banco isolado. Confere autorização, bloqueio de novas reservas, cancelamento idempotente quanto ao estoque, consulta de códigos e encerramento com ou sem compra. O teste de concorrência cobre a recusa de um pedido de ativação durante a retenção da última unidade.

Em homologação, repita a disputa da última peça e da última vaga com dois clientes em aparelhos distintos. Valide uma leitura física do QR correto, de outra visita e de um QR já usado. Confira os avisos com o app em segundo plano, a atualização da agenda ao voltar, a ação de abrir o mapa e o saldo após interrupção de rede. Monitore a duração da rotina e visitas que permanecerem em `PRESENTE` após o fim.
