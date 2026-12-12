# Pagamentos com Mercado Pago, "como no iFood"

## A decisão

O Ilook **recebe** o pagamento na conta Mercado Pago dele e **repassa** a parte da loja depois da entrega,
como o iFood faz. Motivo: o split de marketplace do Mercado Pago (1:1) manda o dinheiro direto para a conta da
loja no pagamento, então ele não segura até a entrega; o modelo que controla a liberação (1:N) só é liberado para
contas atendidas pelo time comercial do Mercado Pago.

## Como o dinheiro anda (já programado em `apps/api`)

1. O cliente faz o pedido. O servidor calcula o total com os preços do banco (nunca do celular).
2. **Pix**: o servidor cria uma *order* na API Orders do Mercado Pago (`POST /v1/orders`, Pix, prazo mínimo de
   30 minutos) com `external_reference` = id do pedido e o header `X-Idempotency-Key`. O app mostra o Pix copia e
   cola, o QR Code e, se a imagem não vier, um botão para a página do Pix no Mercado Pago.
   (A API antiga `/v1/payments` virou “legacy” no Mercado Pago, e nela o Pix de teste nunca é aprovado.)
   **Cartão**: o servidor cria uma preferência do Checkout Pro (`POST /checkout/preferences`) e o app abre a página do
   Mercado Pago. O cartão é digitado lá; o Ilook nunca vê nem guarda dados de cartão.
3. O Mercado Pago chama `POST /webhooks/mercadopago` (aviso do tipo `order` para Pix e `payment` para cartão; a mesma rota recebe eventos de assinatura e chargeback).
   O servidor:
   - confere o header `x-signature` (HMAC-SHA256 de `id:[data.id];request-id:[x-request-id];ts:[ts];` com a
     assinatura secreta). Sem assinatura válida: responde 401;
   - registra a notificação uma vez só (tabela `notificacoes_mp`). Repetida: ignora;
   - **não confia no corpo da notificação**: busca a order ou o pagamento na API do Mercado Pago;
   - cobrança que não existe (ex.: botão “Simular” do painel) → responde 200 e só registra;
     Mercado Pago fora do ar → responde 500 e o Mercado Pago reenvia depois;
   - confere valor e moeda contra o pedido; se bater e estiver `approved`, o pedido vira **PAGO**.
4. Só depois disso a loja vê o pedido. O dinheiro fica na conta Mercado Pago do Ilook até ser liberado pelo provedor.
5. O pedido vira **ENTREGUE** quando o cliente confirma o código de 4 números. Nesse momento nasce o repasse:
   valor dos produtos − comissão do plano − tarifa online configurada. A taxa de entrega fica com o Ilook no piloto.
6. O repasse fica previsto para a confirmação de entrega (`PRAZO_REPASSE_DIAS=0`). A rotina envia o Pix automaticamente
   quando houver saldo disponível, a chave da loja tiver sido validada e não houver chargeback em análise. O Mercado Pago
   pode liberar o saldo depois da entrega; nesse caso, o repasse aguarda. O admin continua podendo consultar e registrar
   um repasse manual pela tela Administração.
7. Pedido **recusado ou cancelado depois de pago** → estorno automático (Pix: `POST /v1/orders/{id}/refund`;
   cartão: `POST /v1/payments/{id}/refunds`; com idempotência). Se o estorno falhar, fica listado para o admin
   tentar de novo (`/admin/estornos`). Pedido **cancelado antes de pagar** → o Pix é cancelado no Mercado Pago
   (`POST /v1/orders/{id}/cancel`), para o cliente não pagar por engano.
8. Pix não pago no prazo → o Mercado Pago avisa `cancelled` → pedido cancelado. Se o Pix for pago depois disso,
   o servidor estorna sozinho.

9. Um chargeback é consultado na API do Mercado Pago e aparece em Administração. Enquanto estiver aberto, repasses
   ainda não enviados ficam bloqueados. Uma transferência já aceita pelo Mercado Pago não é cancelada automaticamente;
   o sistema acompanha o resultado sem pedir um segundo estorno.

A taxa de entrega fica com o Ilook enquanto o app do entregador não existe; ela vai pagar o entregador quando
o app dele for ligado.

## Planos, tarifa online e recorrência

- **Essencial:** R$ 79,90 por mês + 5% de comissão sobre produtos.
- **Profissional:** R$ 149,90 por mês + 3% de comissão sobre produtos.
- **Tarifa online:** percentual separado, ainda a definir. Até essa decisão, `TAXA_PAGAMENTO_ONLINE_BPS=0`;
  assim o sistema não desconta uma tarifa online adicional da loja.
- O lojista autoriza a mensalidade recorrente do plano após a aprovação, sem teste grátis. A primeira cobrança só
  acontece depois da autorização no checkout. Pagamento recusado inicia sete dias de tolerância; vencido esse prazo,
  a loja fecha até a mensalidade ser regularizada.
- Lojas que já estavam aprovadas antes desta migração ficam ativas como legado para evitar fechamento em massa;
  o app oferece adesão voluntária à recorrência. Ao iniciar a adesão, a loja fecha até a primeira cobrança ser aprovada.
  Lojas ainda não aprovadas ficam com assinatura pendente e precisarão autorizar a recorrência após a aprovação.

## Cadastro e validação da chave Pix

O lojista informa ou altera a chave em **Configurações**. Toda alteração remove a validação anterior. O admin confere
titularidade/dados da loja pela fila **Pix pendente**; só uma chave validada pode receber repasse automático. Em produção,
use uma chave pertencente à pessoa/empresa cadastrada para a loja. Chaves de lojas existentes entram nessa fila como
pendentes de conferência; a migração não as marca como validadas automaticamente.

## Transferências automáticas (Mercado Pago Payouts)

Payouts usa uma aplicação e um Access Token separados da aplicação de pagamentos. O saldo precisa estar disponível
na conta de origem. Em produção, o Mercado Pago também exige assinatura Ed25519 nas requisições, com a chave pública
registrada junto ao Mercado Pago e a chave privada apenas no servidor. Configure a notificação HTTPS em
`/webhooks/mercadopago/payouts`; o callback encaminha IDs e o servidor consulta o estado autenticado na API antes de
marcar o repasse como pago. O mínimo configurado é R$ 1,00 por transferência.

Para preparar no computador:

1. No painel de integrações, crie uma aplicação específica para **Payouts** e copie o Access Token do ambiente de
   teste para `MERCADOPAGO_PAYOUTS_ACCESS_TOKEN` em `apps/api/.env`.
2. Informe em `URL_PUBLICA_API` o endereço HTTPS público da API. O callback usado será
   `https://SEU-DOMINIO/webhooks/mercadopago/payouts` (ou defina essa URL em
   `MERCADOPAGO_PAYOUTS_WEBHOOK_URL`).
3. Em produção, gere um par de chaves Ed25519, envie a chave pública ao Mercado Pago conforme o processo de ativação
   da conta Payouts e guarde a chave privada PEM somente no backend em `MERCADOPAGO_PAYOUTS_PRIVATE_KEY`. Não a
   coloque no app, no Git nem no chat.
4. Rode primeiro com credenciais de teste. Payouts é independente da aplicação de pagamentos, portanto precisa de
   saldo de teste na conta de origem e a loja precisa ter uma chave Pix válida conferida pelo admin.

## Teste de verdade no Mercado Pago (modo teste, sem dinheiro de verdade)

Precisa do seu computador com o Ilook rodando (veja o README) e de uma conta no Mercado Pago.
**As chaves vão só no arquivo `apps/api/.env` do seu computador**: nunca no código, nunca no Git, nunca no chat.

### 1. Endereço público para o aviso (túnel)

O Mercado Pago precisa de um endereço `https://` na internet para avisar o servidor. No Windows, use o túnel
gratuito da Cloudflare:

1. No PowerShell: `winget install --id Cloudflare.cloudflared` (instala o túnel; só na primeira vez).
2. Ligue o servidor (`npm run dev` em `apps/api`).
3. Em outro terminal: `cloudflared tunnel --url http://localhost:3333`.
   Ele mostra um endereço como `https://palavras-aleatorias.trycloudflare.com`. Deixe esse terminal aberto.
   **O endereço muda toda vez que você liga o túnel**; aí é preciso trocar no painel do Mercado Pago.

### 2. Painel do Mercado Pago

1. Entre em https://www.mercadopago.com.br/developers/panel/app (Suas integrações) e crie uma aplicação de
   pagamentos online (se ainda não tiver).
2. Como o token de teste anterior foi exposto no histórico de trabalho, revogue-o/renove-o no painel. Depois, em
   **Credenciais de teste**, copie o novo **Access Token** e cole somente em `apps/api/.env`:
   `MERCADOPAGO_ACCESS_TOKEN=...` (o de teste também começa com `APP_USR`).
3. Em **Webhooks > Configurar notificações**, no **modo de teste**:
   - URL: `https://SEU-ENDERECO.trycloudflare.com/webhooks/mercadopago`
   - Eventos: **Order (Mercado Pago)** (Pix), **Pagamentos** (cartão), `subscription_preapproval`,
     `subscription_authorized_payment` e `topic_chargebacks_wh`.
   - Salve e copie a **assinatura secreta** para `apps/api/.env`: `MERCADOPAGO_WEBHOOK_SECRET=...`
4. Pare o servidor (Ctrl+C) e ligue de novo (`npm run dev`), para ele ler o `.env`.

### 3. Conferir antes de testar

Em `apps/api`: `npm run mp:conferir -- https://SEU-ENDERECO.trycloudflare.com`

Ele confere, sem cobrar nada: se o token funciona e de qual conta é, se a assinatura secreta está preenchida,
se a internet chega no servidor e se o webhook recusa aviso sem assinatura. Não mostra as chaves.

Depois, no painel do Mercado Pago, use o botão **Simular** do webhook. No terminal do servidor deve aparecer
um aviso “cobrança que não existe no Mercado Pago” (o simulador manda um id inventado): isso prova que a
**assinatura secreta confere**. Se aparecer “assinatura inválida”, a assinatura no `.env` não é a desta aplicação.

### 4. Pagar um pedido com Pix de teste

1. Abra o app no navegador (`npx expo start`, tecla `w`).
2. Cadastre um cliente com o nome **Apro Teste**. No modo de teste, o Mercado Pago aprova sozinho o Pix de quem
   se chama `APRO` (o Ilook manda esse nome em maiúsculas; em produção é só um nome).
3. Faça um pedido com **Pix** numa loja aberta.
4. Em alguns segundos o pedido vira **Pago**. No terminal do servidor aparece
   `notificação do Mercado Pago ... resultado: pedido pago`. Se a loja estiver com o app aberto, o alarme toca.

Também dá para testar: a loja recusar o pedido pago → o servidor pede o estorno (`/v1/orders/{id}/refund`);
cancelar um pedido antes de pagar → o Pix é cancelado no Mercado Pago.

### 5. Cartão de teste (Checkout Pro)

O cartão de teste precisa de **contas de teste** (uma de vendedor, uma de comprador), criadas no painel em
**Contas de teste**. Use as credenciais da conta de teste **vendedor** no `.env`, faça a compra numa **janela
anônima** entrando com a conta de teste **comprador**, e use um **cartão de teste** do Mercado Pago com o nome do
titular **APRO** (aprovado) ou **OTHE** (recusado).

### 6. Mensalidade recorrente no cartão de teste (assinatura)

A mensalidade do plano é uma **assinatura do Mercado Pago** (`/preapproval`, sem período grátis). O lojista
autoriza no checkout do Mercado Pago; quando a cobrança aprovada é confirmada com o Mercado Pago, a loja fica **ATIVA**.
Uma cobrança recusada abre a tolerância de 7 dias; passado o prazo, a loja é pausada.

**Como a confirmação chega (regra desde 10/12/2026): webhook OU conferência oficial com o Mercado Pago.**
O Mercado Pago não garante os avisos de assinatura: na documentação de webhooks de Assinaturas, a configuração por
"Suas integrações" aparece como não disponível para Assinaturas, e no modo de teste com conta de **usuário de teste**
nenhum aviso chegou (o Pix chegou em 6 s). Por isso o servidor também **pergunta ao Mercado Pago**, com o token do
Ilook, como estão a assinatura e as cobranças dela:
- a cada minuto, a rotina confere as mensalidades ainda não em dia, no máximo uma vez a cada
  `MINUTOS_CONFERENCIA_ASSINATURA` (padrão 2) por assinatura; mensalidade ATIVA só é conferida quando a próxima
  cobrança vence (uma vez por hora); checkout nunca aberto há mais de 3 dias, uma vez por hora;
- o lojista pode pedir a conferência na hora ao voltar do checkout: `POST /minha-loja/assinatura/conferir`
  (no máximo a cada 20 s por loja).
As regras são as mesmas do webhook: valor do plano, em reais, só a assinatura atual da loja; a cobrança mais recente
é a que vale. Os dados vêm só da API do Mercado Pago, nunca do app ou do lojista.

O teste usa uma **loja de teste** criada só para isso ("Loja Teste Assinatura", marcada como fictícia), cujo dono
tem o e-mail da **conta compradora de teste**. As lojas do `npm run semear` não servem: não têm dono acessível.

1. Painel do Mercado Pago > sua aplicação > **Contas de teste** > criar uma conta **Comprador**, país **Brasil**.
   Anote o usuário e a senha (ficam só com você).
2. No `apps/api/.env`, acrescente `MP_TESTE_EMAIL_COMPRADOR=` com o **e-mail dessa conta de teste**.
   Se o painel mostrar só o usuário, entre com ela numa janela anônima no Mercado Pago e veja o e-mail no perfil.
3. No webhook (modo **teste**), deixe marcado também **Planos e assinaturas** (`subscription_preapproval` e
   `subscription_authorized_payment`). No teste eles não chegam (ver acima); a conferência resolve.
4. Dê dois cliques em **`testar-assinatura.bat`**. Ele liga o túnel e o servidor, prepara a loja de teste, cria a
   assinatura e abre o checkout numa janela **InPrivate** do Edge.
5. Na janela InPrivate: entre com a conta **compradora de teste**, pague com um **cartão de teste de crédito**
   (lista em "Cartões de teste" na documentação) com o titular **APRO** e confirme.
6. A janela do teste acompanha: `PENDENTE` → `AGUARDANDO_PAGAMENTO` (autorizou) → `ATIVA` (cobrança aprovada),
   em até uns 2 minutos depois do pagamento. No fim, mostra as conferências e avisos que o servidor registrou.
7. Para ver o que o Mercado Pago sabe (só leitura, não ativa nada): dois cliques em **`conferir-assinatura.bat`**,
   com o servidor ligado.

Nunca use cartão real, conta real nem credenciais de produção neste teste. A trava do script só aceita a loja
fictícia "Loja Teste Assinatura" e só cria a assinatura se o token do `.env` for de uma conta de **teste** do Brasil.

Rodar de novo é seguro: se a assinatura de teste já foi **autorizada** no Mercado Pago, o script não cria outra (só
espera a conferência). Se não foi autorizada (checkout abandonado, cartão recusado), o script a **cancela no Mercado
Pago de teste** e cria outra. Avisos atrasados da assinatura antiga ficam registrados, mas não mudam a loja.

O que já aconteceu no primeiro teste real (10/12/2026):
- **"Uma das partes ... é de teste"** no checkout: a página foi aberta no navegador normal (conta real ou visitante).
  Use a janela **InPrivate** e entre com a conta **compradora de teste**.
- **Pagamento aprovado no checkout, mas a loja continuou PENDENTE**: o histórico do webhook (painel > sua aplicação >
  Webhooks > Notificações enviadas) não mostrava nenhuma tentativa, nem com erro. Sinal de que os eventos de
  assinaturas (e de pagamentos) não estavam marcados em **Configuração de webhooks** > modo de teste. Depois de
  marcados, mesmo assim **nenhum aviso de assinatura chegou** (a assinatura estava autorizada no Mercado Pago).
  Daí a conferência oficial descrita acima.
- Uma linha em branco no `.env` (ex.: `URL_RETORNO_CHECKOUT=`) agora conta como não preenchida.

### Sem credenciais

Sem `MERCADOPAGO_ACCESS_TOKEN`, a API usa um **Mercado Pago fictício** (só desenvolvimento; a API se recusa a
subir assim em produção). O app mostra o aviso e o botão "Simular pagamento aprovado (teste)", que passa pelo
mesmo webhook assinado, no mesmo formato do Mercado Pago (Pix como `order`, cartão como `payment`).

## Pontos para decidir antes de lançar

- **Contador/jurídico**: o Ilook passa a receber dinheiro em nome das lojas e repassar. Vale confirmar notas
  fiscais, impostos e se há exigência do Banco Central para o volume esperado.
- **Tarifa online do Ilook** continua sem percentual definido (`TAXA_PAGAMENTO_ONLINE_BPS=0`). Defina o percentual
  antes de começar a descontá-la das lojas. As tarifas cobradas pelo Mercado Pago dependem da conta, meio de pagamento
  e prazo de liberação; confira os valores no painel/contrato do Ilook.
- **Prazo do dinheiro na conta do Ilook** (na hora, 14 ou 30 dias, conforme a configuração da conta) precisa
  vir antes do prazo de repasse às lojas.

Para habilitar recorrência em produção, inclua os eventos de assinatura listados acima na aplicação de pagamentos.
Para habilitar transferências, configure também a aplicação Payouts separada, credenciais, chave Ed25519 e callback
HTTPS. Sem estas credenciais, a fila mantém os repasses no banco e não envia transferências.

Fontes (documentação do Mercado Pago): Webhooks (`developers/pt/docs/your-integrations/notifications/webhooks`),
Pix na API Orders (`developers/pt/docs/checkout-api-orders/payment-integration/pix`), teste de Pix
(`developers/pt/docs/checkout-api-orders/integration-test/pix`), status da order
(`developers/pt/docs/checkout-api-orders/payment-management/status/order-status`), notificações de order
(`developers/pt/docs/checkout-api-orders/notifications`) e reembolsos
(`developers/pt/docs/checkout-api-orders/payment-management/refunds-cancellations`).
