# Retomada da Missão iLook

- **Data:** 27/12/2026
- **Raiz:** `C:\Users\ttiag\Documents\ClaudeWorkspace\ilook`
- **Branch local e remota:** `missao/v5-operacao-divinopolis-20261227` (commit `ebd81d8` no GitHub; `main` preservada em `d974f9a`)
- **Pacote V5 saneado:** `C:\Users\ttiag\Documents\ClaudeWorkspace\iLook-Projeto-Completo-V5.zip`
- **Pacote de Identidade Sonora V5:** `C:\Users\ttiag\Documents\ClaudeWorkspace\iLook-Identidade-Sonora-V5.zip` (4 propostas de assinatura + 24 eventos em WAV 48 kHz originais e M4A otimizados)

## Estado comprovado em 27/12/2026

### 1. Código, testes locais, identidade visual e GitHub ✅
- **162/162 testes automatizados aprovados (0 falhas, 0 pulos):** baseline V4 (120/120 com FFmpeg), Shared/Painel/Mobile (28/28), Config Android (2/2), V5 operacional (4/4), C17–C21 + 24h Divinópolis (5/5), Sistemas 04/06/09/10 (3/3).
- **Kit visual de 16 telas aplicado e auditado ao vivo no Chrome (390×844):**
  - Novos ícones `iL` (`icon.png`, `adaptive-icon.png`, `monochrome-icon.png` com recorte vazado nítido e `splash-icon.png`) gerados em `apps/ilook/assets` e `apps/entregador/assets` com fundo `#011546` sem costura.
  - Artes oficiais Play Store organizadas em `docs/play-store/` (`iLook-Icone-512.png`, `iLook-Entregador-Icone-512.png`, `iLook-Capa-1024x500.png`).
  - Telas V5 implementadas e alinhadas ao kit: **Minha loja** (`apps/ilook/app/lojista/index.tsx`), **Estoque com Baixa no Balcão** (`apps/ilook/app/lojista/produtos.tsx`), **Painel do Fundador + Central de Emergência** (`apps/ilook/app/admin.tsx`), **Meus Ganhos** (`apps/ilook/app/entregador/ganhos.tsx`) e **Oferta de Corrida** (`apps/ilook/app/entregador/index.tsx`).
  - **Auditoria visual ao vivo (0 erros de console, 0 falhas de rede)** encontrou e corrigiu 6 pontos reais: banner flutuante `"1 pedido novo"` que sobrepunha botões (ocultado em `/lojista`, reposicionado sem tab bar e trocado emoji por Ionicons), ordenação natural de tamanhos `P · M · G · GG`, confirmação inline no card da baixa no balcão, mascaramento completo dos valores das movimentações ao ocultar saldo, pluralização e badges em português na Central de Emergência, e formulário de cidade recolhível no Admin.
- **Todos os 10 sistemas operacionais (seção 19.1)** implementados e testados localmente (`023`, `024` e `025`).
- **SLA aprovado no código:** 2 min aviso, 5 min meta de aceite, 10 min encaminhamento à central, cancelamento automático **desligado**.
- **Restauração isolada (`restauracao-local.ts`):** aprovada com todas as **26 migrações (`001`–`025`)**; roteiro manual `pg_dump`/`pg_restore` em `docs/backup-postgres-render.md`.
- **Carga progressiva local:** 0 erros em 100, 500, 1.000, 2.000 e **5.000 requisições simultâneas** (563 req/s, p95 8,88 s, RSS 360 MiB; medição local PGlite/Fastify).

### 2. Render — Homologação (`ilook-api-staging.onrender.com`) ✅
- **Deploy Live:** `dep-dcopd9rtqb8s738isqm0` (commit `ebd81d8`, migrações `018`–`025` aplicadas no PostgreSQL 18.7).
- **Validação `verificar-staging.mjs`:** **7/7 verde (`aprovado: true`, exit 0)** — `/pronto`, `/recursos`, `/google/opcoes`, `/retorno/checkout`, `/retorno/assinatura`, `/excluir-conta`, `/privacidade`.
- **Variáveis preservadas/adicionadas:** `TAXA_PAGAMENTO_ONLINE_BPS=0`, `SAQUES_PIX_HABILITADOS=0`, `REPASSES_AUTOMATICOS_HABILITADOS=0`, `GOOGLE_OAUTH_WEB_CLIENT_ID`, `GOOGLE_OAUTH_ANDROID_CLIENT_IDS`.
- **Pendências de infra:**
  - `ilook-staging-db` (Free) **expira em 11/01/2027** e não possui backup automático no Render (usar roteiro `docs/backup-postgres-render.md`).
  - **Ambiente de produção isolado ainda não existe** (aguarda autorização do titular para provisionar serviço e banco pago dedicado).

### 3. Mercado Pago Developers — Auditado 🟡
- **Aplicação oficial:** **`App Ilook`** (`6383937943196760`), webhook de teste em `https://ilook-api-staging.onrender.com/webhooks/mercadopago` com os 4 grupos de eventos (`Pagamentos`, `Order`, `Contestações`, `Planos e assinaturas`).
- **Aplicação secundária:** `Ilook` (`8139916164251822`, túnel Cloudflare antigo; preservada sem apagar).
- **Produção NÃO ativada:** exige preenchimento do formulário *"Ative o ambiente de produção"* pelo titular (e destino de produção pronto antes de transferir chaves).
- **OAuth / Split 1:1:** não configurado (`Integração para a sua conta`, sem Redirect URI/PKCE).
- **ALERTA DE MARGEM (tarifas reais da conta — recebimento Na hora):**
  - **Pix:** `0,99%`
  - **Cartão de crédito (à vista / parcelado comprador):** `4,98%` (2,49% + 2,49%)
  - Com `TAXA_PAGAMENTO_ONLINE_BPS=0`, toda venda no **cartão gera prejuízo direto** no pedido de R\$ 65,90 (`-R$ 0,28` no plano Essencial 5% e `-R$ 1,48` no Profissional 3%). Pix gera margem positiva (`+R$ 2,35` no Essencial e `+R$ 1,15` no Profissional).

### 4. Expo / EAS e Google Play Console 🟡
- **Expo (`https://expo.dev/login`):** aba aberta aguardando login pessoal do Tiago na conta `ilook`.
- **Google Play Console (`https://play.google.com/console`):** nenhuma das duas contas Google logadas (`ttiagonunes157@gmail.com` e `brasil.compreaq@gmail.com`) possui conta de desenvolvedor criada (ambas caem em `/signup`).
- **Estágio atual comprovado:**
  - `com.ilook.app` (iLook): **pronto para homologação (backend 7/7 verde); build Android e Play Console pendentes**.
  - `com.ilook.entregador` (iLook Entregador): **pronto para homologação (backend 7/7 verde); build Android e Play Console pendentes**.
