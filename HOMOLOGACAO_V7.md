# Relatório de Homologação — Missão V7 do iLook
**Mensalidades, Tesouraria do Fundador, Saques via Pix (Lojistas, Entregadores e Fundador) e Alternativas de Provedor**

- **Data da consolidação:** 28/12/2026
- **Branch Git:** `missao/v5-operacao-divinopolis-20261227`
- **Estado operacional de produção:**
  - `SAQUES_PIX_HABILITADOS=0` (**DESLIGADO** — nenhuma transferência bancária real habilitada)
  - `REPASSES_AUTOMATICOS_HABILITADOS=0` (**DESLIGADO**)
  - `TAXA_PAGAMENTO_ONLINE_BPS=0` (preservada para o piloto)
  - SLA de lojas preservado em 2 / 5 / 10 minutos (cancelamento automático **DESLIGADO**)
  - Publicação na Google Play Store: **NÃO executada** nesta etapa (conforme instrução)

> **Declaração obrigatória:** Nenhum Pix real foi declarado validado com base em simulação local. Todos os registros e vídeos de simulação carregam explicitamente o selo **`SIMULAÇÃO — SEM VALOR BANCÁRIO`**.

---

## 1. Verificação de Acesso ao Mercado Pago Payouts (Auditoria Factual)

Conta autenticada verificada pessoalmente pelo titular no painel oficial (`https://www.mercadopago.com.br/developers/panel/app`):
- **Titular / Conta:** `NUNESTIAGO20230419031941` · User ID `1356138240` (Brasil; painel lateral exibe ferramentas de vendedor e `Portabilidade de salário`, indicando perfil PF).
- **Aplicações existentes (8 no total; nenhuma 3ª aplicação do iLook criada e nenhuma excluída ou re-chaveada):**
  1. **`App Ilook` (`6383937943196760`)** — Aplicação oficial vinculada ao staging do iLook (`Checkout Transparente` + `API de Orders`, webhook de teste configurado para `https://ilook-api-staging.onrender.com/webhooks/mercadopago` nos eventos `Pagamentos`, `Order`, `Contestações` e `Planos e assinaturas`). Conforme a documentação oficial do Mercado Pago (`docs/payouts/create-application`), não existe produto "Payouts" separado na tela "Criar aplicação"; o produto oficial indicado para Payouts é justamente `Checkout Transparente` + `API de Orders`.
  2. **`Ilook` (`8139916164251822`)** — Aplicação legada com webhook apontando para túnel Cloudflare antigo (`sending-wooden-testimony-hidden.trycloudflare.com`). Preservada sem alterações.
- **Taxas exibidas na conta (`/costs-section`):** apenas tarifas de **recebimento** (Checkout Pix 0,99%, Cartão 4,98%, Open Finance 0,00%, Boleto R$ 3,49). Nenhuma tarifa, limite ou titularidade de **envio (Payouts / Pix-out)** é exibida para a conta.
- **Sondagem técnica autenticada em Teste (sem segredos expostos):** chamada oficial `POST https://api.mercadopago.com/v1/payouts` com Access Token de Teste (`test_user` MLB), cabeçalhos `X-test-token: true`, `X-enforce-signature: false`, `X-Idempotency-Key` e `config.notification_url` retornou **HTTP `403` (`"At least one policy returned UNAUTHORIZED."`)**.

### Tabela de Acesso por Aplicação e Ambiente

| Aplicação (ID) | Ambiente | Acesso à conta | Acesso ao produto Payouts | Validação técnica (lojista / entregador / mesma titularidade) | Evidência (sem segredos) | Impedimento | Próxima ação |
|---|---|---|---|---|---|---|---|
| **App Ilook** (`6383937943196760`) — **Oficial** | **Teste** | **Confirmado** | **Pendente de habilitação** | **Pendente de habilitação** (todos os 3 fluxos bloqueados no gateway) | Painel exibe `Checkout Transparente` + `API de Orders` e credenciais de teste; `POST /v1/payouts` com `X-test-token: true` retornou HTTP `403` (`UNAUTHORIZED`). | Política de acesso a Payouts não habilitada pela equipe de Integrações do Mercado Pago nesta conta/aplicação. | Enviar solicitação (minuta abaixo) ao suporte oficial do Mercado Pago após aprovação do Tiago; em paralelo avançar com provedor alternativo (Seção 2). |
| **App Ilook** (`6383937943196760`) — **Oficial** | **Produção** | **Confirmado** | **Pendente de habilitação** | **Pendente de habilitação** (nenhum envio real executado) | Painel exibe botão "Começar" (Credenciais de Produção não ativadas) e nenhuma tela de cadastro de chave pública Ed25519 para assinatura de Payouts. | Produção não ativada, Payouts não habilitado comercialmente e par Ed25519 sem registro junto à equipe de Integrações. | Ativar produção na conta PJ/definitiva, solicitar liberação de Payouts + cadastro de chave pública Ed25519 (gerada no backend, chave privada restrita ao cofre). |
| **Ilook** (`8139916164251822`) — **Legada** | **Teste** | **Confirmado** | **Não foi possível confirmar** | **Não foi possível confirmar** (não utilizada pelo backend) | Webhook aponta para túnel Cloudflare desativado; preservada intocada para evitar quebra acidental. | Aplicação legada fora do fluxo oficial. | Manter inativa/preservada; concentrar homologação apenas na `App Ilook` (`6383937943196760`). |
| **Ilook** (`8139916164251822`) — **Legada** | **Produção** | **Confirmado** | **Pendente de habilitação** | **Indisponível** | Produção não ativada ("Começar"). | Não recomendada; sem vínculo com o staging/produção do iLook. | Não ativar; manter `App Ilook` (`6383937943196760`) como aplicação única oficial. |

### Canal Oficial e Minuta de Solicitação ao Mercado Pago (Aguardando Aprovação do Tiago — NÃO ENVIADA)

- **Central oficial de suporte:** `https://www.mercadopago.com.br/developers/pt/support/center`
- **Abertura de chamado técnico:** `https://www.mercadopago.com.br/developers/pt/support/center/tickets`

> **Minuta sugerida (somente enviar após revisão e autorização expressa do Tiago):**
>
> *Assunto:* Solicitação de habilitação do produto Mercado Pago Payouts (Transferências Pix) — Aplicação App Ilook (`6383937943196760`)
>
> *Mensagem:* Olá, equipe de Integrações do Mercado Pago. Desenvolvemos o marketplace local **iLook** (aplicação oficial `App Ilook`, ID `6383937943196760`, configurada com Checkout Transparente e API de Orders). Ao realizar a validação oficial em ambiente de teste (`POST /v1/payouts` com `X-test-token: true`), recebemos HTTP `403` (`At least one policy returned UNAUTHORIZED`). Solicitamos: (1) verificação de elegibilidade comercial e habilitação da API de **Payouts / Transferências via Pix** em Teste e posteriormente em Produção; (2) confirmação das titularidades permitidas (envio a terceiros CPF/CNPJ para repasse a lojas e entregadores e envio para conta bancária de mesma titularidade do iLook para liquidação de comissões e mensalidades); (3) confirmação de tarifas, limites operacionais e se recebimentos de vendas e assinaturas (`PreApproval`) são liquidados na mesma conta de origem; e (4) orientações para o envio da chave pública **Ed25519** de assinatura das requisições em produção. Obrigado.

---

## 2. Pesquisa Oficial de Alternativas de API Pix de Saída (Seção 5.3)

**Data da consulta às documentações e páginas oficiais:** `28/12/2026`.

| Critério obrigatório | **Asaas** *(Candidata Primária Provisória)* | **Banco Inter Empresas** *(Candidata Custo Zero PJ)* | **Efí Bank (antiga Gerencianet)** *(Candidata Secundária)* |
|---|---|---|---|
| **Fontes oficiais** | [Docs Transferências Pix](https://docs.asaas.com/reference/transferir-para-outra-instituicao-financeira-ou-chave-pix) · [Preços e Taxas](https://www.asaas.com/precos-e-taxas) · [Subcontas/Split](https://docs.asaas.com/docs/split-de-pagamentos) | [Portal Developers Banking](https://developers.inter.co/references/banking) · [Conta Digital PJ](https://inter.co/empresas/conta-digital-pj/) | [Docs API Pix Envio](https://dev.efipay.com.br/docs/api-pix/pix-envio-recebimento) · [Tarifas](https://sejaefi.com.br/tarifas) |
| **Pix por chave a terceiros (CPF e CNPJ — lojas e entregadores)** | **Confirmado** (`POST /v3/transfers` com `pixAddressKey` CPF, CNPJ, EMAIL, PHONE ou EVP e permissão `TRANSFER:WRITE`). | **Confirmado** (`POST /banking/v2/pix` por chave CPF, CNPJ, e-mail, celular ou EVP em conta PJ com escopo `pagamento-pix.write`). | **Confirmado** (`PUT /v3/gn/pix/:idEnvio` com escopo `pix.send` para CPF/CNPJ de terceiros). |
| **Transferência para mesma titularidade do iLook (mensalidades e comissões)** | **Confirmado** (`POST /v3/transfers` para conta bancária/Pix própria verificada; sem restrição de terceiros). | **Confirmado** (`POST /banking/v2/pix` suporta conta de mesma titularidade do CNPJ). | **Confirmado** (possui escopo/endpoint específico `gn.pix.sameownership.send` / `same-ownership`, exigindo webhook configurado). |
| **CNPJ, KYC, ativação de API e elegibilidade marketplace** | **Depende de análise** (exige conta PJ/MEI/CNPJ aprovada no KYC para operação comercial; suporta marketplaces e subcontas mediante validação comercial/compliance). | **Depende de análise** (exige conta PJ CNPJ ativa no Banco Inter; criação de aplicação OAuth2 + mTLS feita pelo usuário Master no Internet Banking PJ; uso para repasses de marketplace exige verificação dos termos da conta PJ e enquadramento regulatório). | **Depende de análise** (exige conta PJ verificada + geração de certificado mTLS; habilitação do escopo `pix.send` passa por liberação de segurança/análise da Efí). |
| **Sandbox, tarifa por Pix, mensalidade, saldo mínimo, idempotência, status e webhooks** | **Confirmado (sandbox e API):** sandbox gratuito (`api-sandbox.asaas.com`), mensalidade R$ 0, saldo mínimo R$ 0, correlação via `externalReference`, consulta `GET /v3/transfers/{id}` e webhooks `TRANSFER_DONE` / `TRANSFER_FAILED`. **Tarifa:** 30 transferências Pix gratuitas/mês em conta PJ; excedentes conforme tabela vigente da conta (**depende de análise / sob consulta** para volume alto). | **Confirmado (sandbox e API):** sandbox gratuito (`cdpj-sandbox.partners.uatinter.co`), OAuth2 + mTLS, cabeçalho obrigatório `x-id-idempotente` (UUIDv4), consulta `GET /banking/v2/pix/{codigoSolicitacao}` e webhooks de pagamento. **Tarifa:** mensalidade R$ 0 na Conta Digital PJ e Pix padrão isento conforme plano vigente (**confirmar limites diários/aprovação master na conta aberta**). | **Confirmado (sandbox e API):** sandbox gratuito (chave oficial `efipay@sejaefi.com.br`), OAuth2 + mTLS, idempotência por `:idEnvio`, consulta por `e2eId`/`idEnvio`, webhooks e devoluções. Mensalidade R$ 0, saldo mínimo R$ 0. **Tarifa:** **1,19% (mín. R$ 0,50)** por envio Pix via API na tabela pública PJ (negociável sob consulta para alto volume — **impacta margens em repasses de R$ 56,90**). |
| **Abastecimento a partir do Mercado Pago (recebimento MP → envio provedor alternativo)** | **Depende de análise operacional:** vendas e mensalidades recebidas no MP são transferidas para a conta de mesma titularidade do iLook no Asaas apenas sobre **recursos efetivamente liquidados e liberados**. O motor de conciliação do iLook proíbe contar o mesmo dinheiro nas duas instituições simultaneamente e preserva 100% das obrigações de terceiros. | **Depende de análise operacional:** mesmo modelo de transferência entre contas de mesma titularidade (MP → Inter PJ) mediante liquidação confirmada e registro de conciliação de origem antes de liberar saques. | **Depende de análise operacional:** mesmo modelo MP → Efí PJ; atenção adicional à soma de tarifas (recebimento MP + 1,19% no cash-out Efí). |
| **Condições regulatórias e comerciais do iLook** | **Depende de análise** (confirmar termos comerciais de subadquirente/marketplace e obter orientação jurídica/contábil sobre guarda de recursos de terceiros vs split direto). | **Depende de análise** (confirmar termos da Conta PJ para repasses recorrentes a terceiros e orientação contábil/jurídica; atenção à regra de aprovação manual no app caso não configurada para usuário master API). | **Depende de análise** (confirmar termos de marketplace e eventual uso de Split Pix Efí caso o recebimento também migre no futuro). |

### Escolha Provisória e Arquitetura Pluggable Implementada
- **Candidata primária provisória para homologação imediata de sandbox:** **Asaas** (cobre terceiros + mesma titularidade, sandbox aberto, 30 Pix/mês sem tarifa inicial, webhooks claros e API pronta para marketplaces).
- **Alternativa recomendada para escala com tarifa zero por Pix:** **Banco Inter Empresas** assim que a conta PJ/CNPJ do iLook estiver aberta e validada pelo titular.
- **Camada implementada no backend ([provedor-pix-saida.ts](file:///C:/Users/ttiag/Documents/ClaudeWorkspace/ilook/apps/api/src/pagamentos/provedor-pix-saida.ts)):** interface única `ProvedorPixSaida` com 5 implementações prontas e testadas em unidade:
  1. `AdaptadorMercadoPagoPayouts`
  2. `AdaptadorAsaasPixSaida`
  3. `AdaptadorEfiPixSaida` (com roteamento automático entre `/v3/gn/pix/:idEnvio` e `/same-ownership`)
  4. `AdaptadorInterPixSaida` (com envio obrigatório de `x-id-idempotente`)
  5. `ProvedorPixSaidaSimulado` (restrito a `ROTAS_DEV=1` / testes locais, sempre emitindo `SIMULAÇÃO — SEM VALOR BANCÁRIO`)
- **Procedimento temporário de pagamento manual externo conciliado:** implementado em `POST /admin/fundador/baixa-manual` ([tesouraria-v7.ts](file:///C:/Users/ttiag/Documents/ClaudeWorkspace/ilook/apps/api/src/servicos/tesouraria-v7.ts)), exigindo permissão exclusiva `fundador_financeiro`, identificador único do extrato bancário (`identificador_extrato` unique), comprovante verificável, trilha na tabela `auditoria_saques_v7` e bloqueio automático caso exista qualquer envio Pix em andamento ou em `EM_CONCILIACAO`.

---

## 3. Resumo Técnico do Que Foi Implementado na V7

1. **Migração aditiva compatível ([026_tesouraria_e_saques_v7.sql](file:///C:/Users/ttiag/Documents/ClaudeWorkspace/ilook/apps/api/src/banco/migracoes/026_tesouraria_e_saques_v7.sql)):**
   - `usuarios.fundador_financeiro` (permissão exclusiva do fundador, separada de admin genérico).
   - Enriquecimento histórico e índice de unicidade `(provedor, conta_recebedora, mp_pagamento_id)` em `faturas_assinatura` + detecção de divergência quando duas cobranças distintas tentam quitar a mesma competência.
   - `conta_destino_ilook` (chave verificada de titularidade do iLook; alteração suspende novos envios e invalida prévias pendentes via `versao`).
   - `saldos_origem_provedor` com `versao` transacional e `conciliacao_versao` em `saques_fundador`, `saques_loja` e `saques_entregador` — garantindo **teto único imune a concorrência** e preservando 100% dos saldos de terceiros mesmo se lojistas ou entregadores sacarem entre duas conciliações.
   - `comissoes_pedido_liquidacao` separando estritamente `comissao_bruta_centavos` de `tarifa_online_centavos` (tarifa online nunca entra em comissões sacáveis) e preservando o plano/bps históricos do pedido.
   - `receitas_ilook_lancamentos` (ledger imutável por origem `MENSALIDADE` vs `COMISSAO`), `saques_fundador`, `saques_fundador_alocacoes`, `confirmacoes_saque_fundador` (autenticação reforçada vinculada a origens, valores, tarifa e versão do destino), `saques_loja`, `saques_loja_repasses` (bloqueando dupla utilização com repasse automático `FILA_LOJAS` ou baixa manual), `baixas_manuais_externas` e `auditoria_saques_v7`.
2. **Motor financeiro e proteções ([tesouraria-v7.ts](file:///C:/Users/ttiag/Documents/ClaudeWorkspace/ilook/apps/api/src/servicos/tesouraria-v7.ts), [repasses.ts](file:///C:/Users/ttiag/Documents/ClaudeWorkspace/ilook/apps/api/src/servicos/repasses.ts), [assinaturas.ts](file:///C:/Users/ttiag/Documents/ClaudeWorkspace/ilook/apps/api/src/servicos/assinaturas.ts), [saques.ts](file:///C:/Users/ttiag/Documents/ClaudeWorkspace/ilook/apps/api/src/servicos/saques.ts)):**
   - Bloqueio total de acesso de admin genérico (403) na tesouraria do fundador e de funcionários comuns (403) nos dados bancários e saques da loja.
   - Recálculo integral no servidor ao confirmar; resposta incerta de rede retém reserva em `EM_CONCILIACAO`; falha definitiva devolve reserva uma única vez às origens corretas (com alocação determinística de tarifa em centavos); estorno/disputa pós-saque gera ajuste negativo próprio + alerta crítico na Central de Emergência sem nunca tocar saldos de terceiros.
   - Exportação de extrato CSV (`GET /admin/fundador/receitas/extrato.csv`) sem dados bancários completos.
3. **Interfaces completas nos 3 clientes:**
   - **Painel Web do Fundador:** [ReceitasIlook.tsx](file:///C:/Users/ttiag/Documents/ClaudeWorkspace/ilook/apps/painel/src/paginas/ReceitasIlook.tsx), [App.tsx](file:///C:/Users/ttiag/Documents/ClaudeWorkspace/ilook/apps/painel/src/App.tsx) e [Admin.tsx](file:///C:/Users/ttiag/Documents/ClaudeWorkspace/ilook/apps/painel/src/paginas/Admin.tsx).
   - **Painel Web do Lojista:** [Financeiro.tsx](file:///C:/Users/ttiag/Documents/ClaudeWorkspace/ilook/apps/painel/src/paginas/Financeiro.tsx) (modo servidor V7 preservando modo offline de testes).
   - **Apps Móveis (`iLook` e `iLook Entregador`):** [financeiro.tsx](file:///C:/Users/ttiag/Documents/ClaudeWorkspace/ilook/apps/ilook/app/lojista/financeiro.tsx), [ganhos.tsx](file:///C:/Users/ttiag/Documents/ClaudeWorkspace/ilook/apps/ilook/app/entregador/ganhos.tsx) (re-exportado por `apps/entregador`), [admin.tsx](file:///C:/Users/ttiag/Documents/ClaudeWorkspace/ilook/apps/ilook/app/admin.tsx) e [index.ts](file:///C:/Users/ttiag/Documents/ClaudeWorkspace/ilook/apps/ilook/src/api/index.ts).

---

## 4. Evidências de Testes por Ambiente

### A) Simulação Local / Testes Automatizados (164/164 PASS · 0 falhas · 0 skips)

| Suíte | Resultado | Cenários comprovados |
|---|---|---|
| `apps/api/test/tesouraria-v7.test.ts` | **3/3 PASS** | **Seção 7 (a–e):** pedido de R$ 65,90 (R$ 59,90 peça 5% = R$ 3,00 + R$ 6,00 frete → Loja R$ 56,90, Entregador R$ 6,00, iLook R$ 3,00); recusa de R$ 3,01; saque R$ 1,00 + "Sacar tudo" R$ 2,00 mantendo R$ 62,90 terceiros; loja R$ 30,00 + R$ 26,90 com bloqueio de baixa manual duplicada; entregador mínimo R$ 1,00 e saque R$ 6,00 (5 saques, 3 saldos zerados); tarifa online 2,5% separada da comissão; reserva de risco + despesas + teto caixa livre R$ 1,50; troca de chave invalidando prévia; perda de rede (`EM_CONCILIACAO`), conciliação de falha definitiva sem devolução dupla e baixa manual externa com ID único.<br>**Seção 8 (a–e):** mensalidade R$ 79,90 com custo R$ 2,90 → R$ 77,00 `A liberar` → R$ 77,00 disponível (3 reenvios mantêm R$ 77,00); segunda cobrança na mesma competência retida como `DIVERGENCIA`; recusa de R$ 77,01 só de mensalidades mesmo com R$ 3,00 em comissões; saque R$ 20,00 + "Sacar tudo" R$ 57,00 preservando R$ 3,00; saque conjunto R$ 57,00 + R$ 3,00 = R$ 60,00 deixando R$ 20,00 em mensalidades; recusa definitiva em saque conjunto com tarifa devolvendo integralmente às duas origens; **concorrência em duas abas sob teto único de R$ 50,00** (somente 1 passa); contestação pós-saque gerando ajuste próprio + alerta crítico e CSV sem chave bancária completa.<br>**Seção 5.3:** adaptadores Asaas, Efí e Banco Inter + arredondamento determinístico de tarifa em centavos. |
| `apps/api/test/*.test.ts` (regressão total c/ FFmpeg) | **134/134 PASS** | Assinaturas, segurança/ataques, criptografia, estornos, Payouts existentes, Feed mídia real, Rewards, C17–C21, simulação 24h Divinópolis. |
| `packages/shared/test/*.test.ts` | **24/24 PASS** | Divisão financeira em centavos, máscaras (incluindo `mascararChavePix`), CPF/CNPJ, chave Pix e titularidade. |
| `apps/painel` (`tsc`, `vite build`, `importacao-v3.test.ts`) | **3/3 PASS** | Compilação de produção e testes do painel. |
| `scripts/config-android.test.mjs` & `scripts/sessao-mobile.test.ts` | **3/3 PASS** | Separação preview/produção dos 2 APKs e sessão mobile. |
| TypeScript (`tsc --noEmit`) nos 4 apps | **4/4 EXIT 0** | `apps/api`, `apps/painel`, `apps/ilook`, `apps/entregador` + exportação web completa de `apps/entregador`. |

### B) Vídeos de Homologação Local (Seção 9 — `SIMULAÇÃO — SEM VALOR BANCÁRIO`)

Gravados contra a API local isolada (PGlite em memória, dados sintéticos, chaves mascaradas, zero credenciais em tela):
- **Vídeo 11 — Saque do Lojista (`R$ 30,00` + `Sacar tudo R$ 26,90`):** [video-11-saque-lojista.mp4](file:///C:/Users/ttiag/Documents/ClaudeWorkspace/evidencias-v7/video-11-saque-lojista.mp4)
- **Vídeo 12 — Saque do Entregador (`iLook Entregador → Meus ganhos R$ 6,00`):** [video-12-saque-entregador.mp4](file:///C:/Users/ttiag/Documents/ClaudeWorkspace/evidencias-v7/video-12-saque-entregador.mp4)
- **Vídeo 13 — Saque do Fundador — Comissão (`R$ 3,00`, recusa `R$ 3,01`, saque `R$ 1,00` + `Sacar tudo R$ 2,00`, `R$ 62,90` terceiros intactos):** [video-13-saque-fundador-comissao.mp4](file:///C:/Users/ttiag/Documents/ClaudeWorkspace/evidencias-v7/video-13-saque-fundador-comissao.mp4)
- **Vídeo 14 — Painel do Fundador — Mensalidades (`R$ 79,90` / líq. `R$ 77,00`, liberação, recusa `R$ 77,01`, saque parcial `R$ 20,00`, saque conjunto `R$ 37,00 + R$ 3,00 = R$ 40,00`, conferência do extrato):** [video-14-saque-fundador-mensalidades.mp4](file:///C:/Users/ttiag/Documents/ClaudeWorkspace/evidencias-v7/video-14-saque-fundador-mensalidades.mp4)

### C) Teste Oficial de Provedor e Produção

- **Mercado Pago Payouts (Teste):** testado oficialmente; **bloqueado por HTTP `403 UNAUTHORIZED`** — aguardando habilitação da equipe de Integrações.
- **Sandbox alternativo (Asaas / Banco Inter / Efí):** adaptadores prontos no código; aguardando criação/login de conta sandbox autorizada pelo titular para execução externa.
- **Produção:** **NÃO ativada** (`SAQUES_PIX_HABILITADOS=0`, `REPASSES_AUTOMATICOS_HABILITADOS=0`).

---

## 5. Pendências por Perfil para Liberação Real

| Perfil | Pendência externa / comercial / regulatória |
|---|---|
| **Fundador (Receitas do iLook)** | 1. Definir conta bancária PJ definitiva do iLook (CNPJ) e cadastrar/verificar na aba `Conta de destino`.<br>2. Aprovar o envio do chamado ao Mercado Pago Payouts **ou** autorizar abertura/conexão de sandbox & produção em provedor alternativo (**Asaas** ou **Banco Inter Empresas**).<br>3. Validação contábil/jurídica para tratamento fiscal de mensalidades, comissões e eventual retirada futura de pró-labore/lucros (fora deste fluxo). |
| **Lojistas** | 1. Habilitação de Pix-out a terceiros (CPF/CNPJ) no provedor escolhido **ou** ativação completa do Split 1:1 com OAuth por lojista no Mercado Pago.<br>2. Manter validação de titularidade da chave Pix (CPF/CNPJ da loja) e regra comercial do prazo de liberação de cartão/Pix. |
| **Entregadores** | 1. Habilitação de Pix-out a terceiros (CPF) no provedor escolhido.<br>2. Conferência de KYC + validação da chave Pix titular (mínimo de R$ 1,00 preservado).<br>3. Somente após homologação oficial no sandbox do provedor e autorização explícita do Tiago: habilitar `SAQUES_PIX_HABILITADOS=1` em produção separada. |
