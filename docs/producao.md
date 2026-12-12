# Checklist de produção do Ilook

Nada desta lista foi ativado. Hoje tudo roda no **ambiente de teste**. Os itens marcados com **(aprovação)** só podem
ser feitos com aprovação explícita do adulto responsável pelo negócio. Isso vale para trocar para credenciais de
produção, ligar cobranças reais e publicar o app.

## 0. Decisões do negócio (antes de tudo)

- [ ] **Tarifa online do Ilook:** o percentual **ainda não foi definido**. Ninguém deve inventar esse número.
      Em produção, o servidor só liga se `TAXA_PAGAMENTO_ONLINE_BPS` estiver escrito de propósito
      (`0` = tarifa desligada; `320` = 3,20%).
- [ ] **Contador e jurídico:** confirmar o modelo "Ilook recebe e repassa", as notas fiscais e os impostos.
- [ ] **Repasses automáticos às lojas:** exigem uma aplicação **separada** do **Mercado Pago Payouts**, com
      credenciais próprias, chave Ed25519 e callback HTTPS (veja `docs/pagamentos-mercadopago.md`). Sem isso, os
      repasses ficam na fila do banco e o admin paga à mão.
- [ ] **Entregadores:** o pagamento de cada corrida (e de um acréscimo, se a loja permitir) vai para a mesma fila de
      repasses. Confirmar com o contador como o entregador recebe (MEI, recibo). Cadastros são aprovados pelo admin,
      que confere a CNH e se a chave Pix é do próprio entregador.
- [ ] **Google Maps Platform** (opcional, pago por uso): só é preciso se alguma loja usar a taxa **pela distância**.
      Sem a chave, essas lojas cobram a taxa fixa delas e a tela da loja avisa isso.
- [ ] **(aprovação)** Autorizar a troca para produção, as cobranças reais e a publicação do app.

## 1. Hospedagem (servidor)

| O quê | Valor em produção | Por quê |
| --- | --- | --- |
| Endereço | HTTPS fixo, ex.: `https://api.seu-dominio.com.br` | O webhook e o app precisam de um endereço estável; o túnel `trycloudflare` muda a cada vez |
| Sempre ligado | Plano que não "dorme" | A rotina de 1 em 1 minuto pausa lojas após a tolerância e processa repasses |
| Banco | PostgreSQL gerenciado, com backup | O banco embutido (`.dados-locais`) é só para o computador |
| `NODE_ENV` | `production` | Desliga as rotas `/dev` e recusa o Mercado Pago fictício |
| `DATABASE_URL` | Endereço do PostgreSQL | Obrigatório em produção |
| `URL_PUBLICA_API` | `https://api.seu-dominio.com.br` | Precisa ser HTTPS; usado pelo Payouts |
| `URL_RETORNO_CHECKOUT` | Página HTTPS do app ou site | Para onde o cliente volta depois do cartão; obrigatória em produção |
| `URL_RETORNO_ASSINATURA` | Página HTTPS do app ou site | Para onde o lojista volta depois de assinar; obrigatória em produção |
| `MERCADOPAGO_ACCESS_TOKEN` | Credencial de **produção** **(aprovação)** | Vai só no painel da hospedagem |
| `MERCADOPAGO_WEBHOOK_SECRET` | Assinatura secreta do webhook no modo **Produção** | Sem ela, todo aviso é recusado (401) |
| `TAXA_PAGAMENTO_ONLINE_BPS` | Decisão do negócio (item 0) | O servidor não liga sem ela em produção |
| `DIAS_TOLERANCIA_ASSINATURA` | `7` | Prazo para regularizar a mensalidade |
| `MINUTOS_CONFERENCIA_ASSINATURA` | `2` (1 a 60) | De quanto em quanto tempo o servidor confere as mensalidades no Mercado Pago |
| `CHAVE_DADOS` | 32 bytes em base64, **só de produção** | Cifra CPF, celular, conta, endereço. Obrigatória. Guarde uma cópia num cofre de senhas: perder = perder os dados |
| `PROXIES_CONFIAVEIS` | `1` (padrão em produção) | Proxies da hospedagem na frente do servidor; o limite de tentativas usa o IP real |
| `DATABASE_CA_CERT` | Só se a hospedagem pedir | Certificado do PostgreSQL; a conexão sempre confere o certificado |
| `PRAZO_REPASSE_DIAS`, `MINUTOS_PARA_PAGAR_PIX` | Revisar com o contador | Prazos de dinheiro |
| `ORIGENS_PERMITIDAS` | Sites HTTPS da versão web, se houver | Quem pode chamar a API pelo navegador |
| `MERCADOPAGO_PAYOUTS_*` | Só com o Payouts configurado | Repasses automáticos (lojas e entregadores) |
| `GOOGLE_MAPS_API_KEY` | Chave com **Geocoding API** e **Routes API**, restrita ao IP do servidor | Taxa pela distância (item 0). Nunca no app |
| `EXPO_ACCESS_TOKEN` | Opcional | Só se ligar o push seguro do Expo |

As chaves vão como **variáveis secretas no painel da hospedagem**: nunca no Git, no app ou no chat. Remova do servidor
de produção as variáveis só de teste (`MP_TESTE_EMAIL_COMPRADOR`).

O servidor se recusa a ligar em produção quando falta o banco, o token, a assinatura secreta, a chave dos dados
(`CHAVE_DADOS`), uma URL de retorno HTTPS ou a tarifa online escrita. Segurança completa em `docs/seguranca.md`.

- [ ] Usuário do banco só com o necessário (sem superusuário) e backup automático cifrado na hospedagem.

## 2. Painel do Mercado Pago (modo Produção)

- [ ] **(aprovação)** Ativar as credenciais de **produção** da aplicação (o Mercado Pago pede dados do negócio).
- [ ] Webhooks > **Produção**: URL `https://api.seu-dominio.com.br/webhooks/mercadopago`, com os eventos
      **Order (Mercado Pago)**, **Pagamentos**, `subscription_preapproval`, `subscription_authorized_payment` e
      `topic_chargebacks_wh`. Copie a assinatura secreta desse modo para `MERCADOPAGO_WEBHOOK_SECRET` na hospedagem.
      Os avisos de assinatura podem não chegar (no teste não chegaram); a mensalidade é confirmada também pela
      conferência do servidor com o Mercado Pago, que precisa do servidor **sempre ligado**.
- [ ] Conferir no painel o prazo de liberação do dinheiro e as tarifas da conta. O dinheiro precisa estar disponível
      antes do repasse às lojas e aos entregadores.
- [ ] Payouts: aplicação separada, com o próprio token, chave Ed25519 e callback HTTPS.

## 3. App (Expo)

- [ ] `EXPO_PUBLIC_API_URL=https://api.seu-dominio.com.br` no build de produção (nunca `http`, IP local ou túnel).
- [ ] Projeto no Expo (EAS) e Firebase para as notificações com o app fechado (`docs/notificacoes.md`).
- [ ] **(aprovação)** Publicar no Google Play e na App Store.

## 4. Primeiro teste em produção (com aprovação)

- [ ] **(aprovação)** Um Pix real de valor pequeno numa loja do próprio negócio: o pedido fica pago pelo webhook.
- [ ] **(aprovação)** Uma mensalidade real de uma loja do próprio negócio: a loja fica ATIVA.
- [ ] Recusar um pedido pago e conferir o estorno.
- [ ] Conferir no painel do Mercado Pago: notificações entregues sem erro.

## Quem faz o quê

| Depende do painel do Mercado Pago | Depende da hospedagem |
| --- | --- |
| Credenciais de produção da aplicação | Endereço HTTPS fixo e certificado |
| URL do webhook no modo Produção e os eventos marcados | Servidor sempre ligado |
| Assinatura secreta do modo Produção (copiar) | PostgreSQL persistente com backup |
| Prazo de liberação do dinheiro e tarifas da conta | Variáveis secretas (`NODE_ENV`, `DATABASE_URL`, token, assinatura secreta, URLs de retorno, tarifa) |
| Aplicação Payouts separada | Variáveis do Payouts, se usar |
