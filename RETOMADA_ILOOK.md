# Retomada da Missão iLook

- **Data:** 28/12/2026
- **Raiz:** `C:\Users\ttiag\Documents\ClaudeWorkspace\ilook`
- **Branch local e remota:** `missao/v5-operacao-divinopolis-20261227` (`main` preservada em `d974f9a`)
- **Relatório completo da Missão V7:** `HOMOLOGACAO_V7.md`
- **Vídeos de homologação local V7 (11 a 14 — `SIMULAÇÃO — SEM VALOR BANCÁRIO`):** `C:\Users\ttiag\Documents\ClaudeWorkspace\evidencias-v7\`
  - `video-11-saque-lojista.mp4`
  - `video-12-saque-entregador.mp4`
  - `video-13-saque-fundador-comissao.mp4`
  - `video-14-saque-fundador-mensalidades.mp4`
- **APKs Android de Homologação (`preview`):** `C:\Users\ttiag\Documents\ClaudeWorkspace\apks-v5-homologacao\`
  - `iLook-V5-Homologacao.apk` (`com.ilook.app` — EAS Build `a05dbb65-58ac-40f8-89bd-40ac3b84b1a5`)
  - `iLook-Entregador-V5-Homologacao.apk` (`com.ilook.entregador` — EAS Build `7459a36a-5ca2-4f46-8378-bdf70c18bc3b`)
  - Cartão com QR Codes: `docs/INSTALAR_APKS_ILOOK_V5.html`
- **Roteiro de testes nos celulares:** `docs/ROTEIRO_TESTE_CELULAR_V5.md`
- **Estúdio Sonoro interativo offline:** `docs/ILOOK_SOUND_STUDIO.html`
- **Pacote de Identidade Sonora V5:** `C:\Users\ttiag\Documents\ClaudeWorkspace\iLook-Identidade-Sonora-V5.zip`
- **Pacote completo saneado (sem credenciais):** `C:\Users\ttiag\Documents\ClaudeWorkspace\iLook-Projeto-Completo-V5.zip`

## Estado comprovado em 28/12/2026

### 1. Missão V7 — Mensalidades, Tesouraria do Fundador e Saques Pix (Código, Testes e Vídeos) ✅
- **Motor financeiro e migração `026_tesouraria_e_saques_v7.sql`:**
  - Permissão exclusiva `fundador_financeiro` (admin genérico barrado com 403); financeiro da loja restrito ao proprietário (funcionário comum barrado com 403).
  - Separação rigorosa entre `mensalidades` (`faturas_assinatura` com histórico imutável, unicidade `(provedor, conta_recebedora, mp_pagamento_id)`, retenção de divergência por competência e ajustes pós-saque) e `comissões` (`comissoes_pedido_liquidacao` separada da `tarifa_pagamento_online` e preservando bps históricos do pedido).
  - **Teto único de recursos próprios livres** com controle transacional `conciliacao_versao` (imune a concorrência entre duas abas e preservando 100% dos saldos de lojas e entregadores).
  - Três ações explícitas no **Painel do Fundador → Financeiro → Receitas do iLook** (`Sacar mensalidades via Pix`, `Sacar comissões via Pix`, `Sacar as duas receitas via Pix` + `Sacar tudo`), prévia recalculada no servidor + autenticação reforçada por senha + trava de alteração de chave + exportação CSV sem dados bancários completos + baixa manual externa conciliada por identificador único de extrato.
  - Saque parcial e integral via Pix (e `"Simular saque Pix"` em homologação com selo **`SIMULAÇÃO — SEM VALOR BANCÁRIO`**) no **Painel Web**, **iLook** (`Minha loja → Financeiro` e `Admin`) e **iLook Entregador** (`Meus ganhos`, preservando mínimo de R$ 1,00 e gestão de chave Pix).
- **Camada pluggable de provedor Pix de saída (`apps/api/src/pagamentos/provedor-pix-saida.ts`):** `AdaptadorMercadoPagoPayouts`, `AdaptadorAsaasPixSaida`, `AdaptadorEfiPixSaida`, `AdaptadorInterPixSaida` e `ProvedorPixSaidaSimulado`.
- **Regressão completa verde:** **164/164 testes automatizados PASS** (API 134/134 c/ FFmpeg incluindo Seções 5.3, 7a–e e 8a–e + Shared 24/24 + Painel 3/3 + Android/Mobile 3/3) e `tsc --noEmit` com 0 erros nos 4 aplicativos.
- **Vídeos 11, 12, 13 e 14 gravados** contra API local isolada (sem dinheiro real, sem dados sensíveis, com selo explícito de simulação).

### 2. Verificação de Acesso ao Mercado Pago Payouts & Alternativas Seção 5.3 ✅ / 🟡
- **Conta Mercado Pago auditada (`NUNESTIAGO20230419031941`, User ID `1356138240`):**
  - `App Ilook` (`6383937943196760`) confirmada como aplicação oficial (`Checkout Transparente` + `API de Orders`).
  - `Ilook` (`8139916164251822`) identificada como legada (preservada sem alterações).
  - **Sondagem oficial em Teste (`POST /v1/payouts` com `X-test-token: true`):** retornou **HTTP `403 UNAUTHORIZED`** → Payouts **Pendente de habilitação** tanto em Teste quanto em Produção (nenhuma credencial exposta; nenhum envio real realizado).
  - **Canal oficial de suporte:** `https://www.mercadopago.com.br/developers/pt/support/center/tickets` (minuta pronta em `HOMOLOGACAO_V7.md` aguardando aprovação do Tiago — **não enviada**).
- **Alternativas oficiais de API Pix de saída pesquisadas em 28/12/2026 (detalhes e tabela em `HOMOLOGACAO_V7.md`):**
  - **Asaas** *(candidata primária provisória para sandbox e marketplace)*
  - **Banco Inter Empresas** *(candidata custo zero por Pix em conta PJ/CNPJ)*
  - **Efí Bank** *(candidata secundária; tarifa pública de 1,19% no cash-out PJ)*
- **Controles de produção preservados:** `SAQUES_PIX_HABILITADOS=0`, `REPASSES_AUTOMATICOS_HABILITADOS=0`, `TAXA_PAGAMENTO_ONLINE_BPS=0`, SLA 2/5/10 min, cancelamento automático desligado. **Nenhum Pix real habilitado ou declarado validado.**

### 3. Identidade Sonora Completa (12 Propostas + 34 Eventos + Voz Natural) ✅
- **12 propostas de assinatura sonora** (voz natural **Kokoro-82M Apache-2.0**, provisória ativa: **`04 · Versão B — Premium Minimalista`**) + **34 eventos sonoros** integrados e empacotados nos dois apps.

### 4. APKs Android (`preview`), Render Homologação e Próximas Ações 🟡
- **Render Staging (`ilook-api-staging.onrender.com`):** live na revisão `a08e111` (`verificar-staging.mjs` 7/7 verde); após revisão/autorização, o deploy da revisão V7 aplicará a migração aditiva `026` mantendo `SAQUES_PIX_HABILITADOS=0` e `REPASSES_AUTOMATICOS_HABILITADOS=0`. (`ilook-staging-db` Free expira em `11/01/2027` — usar `docs/backup-postgres-render.md`.)
- **APKs Android de homologação:** já gerados na V5/V6; após aprovação do Tiago sobre os vídeos 11–14 e a escolha do provedor de saída (MP Payouts vs Asaas/Inter), gerar nova rodada de APKs `preview` incluindo as novas telas V7 de `Minha loja → Financeiro`, `Meus ganhos` e `Admin`.
- **Pendências sob decisão do Tiago:**
  1. Aprovar o envio do chamado de habilitação ao Mercado Pago Payouts (`App Ilook` `6383937943196760`) **e/ou** autorizar abertura/conexão de sandbox no **Asaas** ou **Banco Inter Empresas**.
  2. Fazer login na conta `@ilook` (`tigastiago`) no Expo para vincular o arquivo local `fcm-v1-service-account.json` (habilitando push remoto com app fechado sem recompilar).
  3. **Google Play Console:** publicação mantida pausada até conclusão dos testes nos celulares e aprovação final do titular.
