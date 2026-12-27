# Retomada da Missão iLook

- **Data:** 27/12/2026
- **Raiz:** `C:\Users\ttiag\Documents\ClaudeWorkspace\ilook`
- **Branch local:** `missao/v5-operacao-divinopolis-20261227`
- **Backup V3 anterior à V4:** `C:\Users\ttiag\.gemini\antigravity\brain\c7c2f994-3cc3-4a10-aeff-3678d26e2765\scratch\backup_v3_before_v4`
- **Pacote V5 saneado:** `C:\Users\ttiag\Documents\ClaudeWorkspace\iLook-Projeto-Completo-V5.zip`

## Última ação bem-sucedida
- **Etapa 1 (GitHub):** commit `13297b1` enviado para `origin/missao/v5-operacao-divinopolis-20261227` (`main` preservada em `d974f9a`), SLA atualizado para 2/5/10 min (cancelamento automático desligado).
- **Etapa 2 (Render staging):** `ilook-api-staging` (`srv-dcen53t9el5s73ba5vtg`) atualizado para a branch `missao/v5-operacao-divinopolis-20261227` (`dep-dcooku3tqb8s738gd0bg`, commit `13297b1`), com `REPASSES_AUTOMATICOS_HABILITADOS=0` adicionado. Migrações `018` a `024` aplicadas no PostgreSQL 18.7 (`ilook-staging-db`). Todos os 7 endpoints de `verificar-staging.mjs` retornaram **HTTP 200** (zero 404; apenas `/google/opcoes` reportou `contrato: false` porque `GOOGLE_OAUTH_*` ainda não foram definidos no staging). Rotas V5 `/app/versao` (200), `/admin/fundador` (401 sem auth), `/admin/emergencias` (401 sem auth) e `/dev/*` (404) confirmadas.
- **Aviso crítico do banco staging:** `ilook-staging-db` (Free Tier) **não tem backups/export** no plano gratuito e **expira em 11/01/2027**. Produção exigirá banco pago isolado com backup automático.
- **Etapa 3 (Mercado Pago Developers):** painel autenticado listou as 8 aplicações da conta — incluindo `App Ilook` (`6383937943196760`) e `Ilook` (`8139916164251822`), ambas hoje como *Checkout Transparente / Integração para a sua conta*. Ao abrir `App Ilook`, o Mercado Pago exigiu verificação 2FA ("Valide que esta é a sua conta") e a aba ficou parada nessa tela aguardando o Tiago.
- **Trabalho paralelo concluído durante a espera do 2FA:**
  - **Sistemas 04, 06, 09 e 10** implementados (`025_operacao_avancada.sql`, `operacao-avancada.ts`, `operacao-avancada-v5.test.ts` — **3/3 aprovados**; total local agora **162/162 aprovados**, 0 falhas, 0 pulos).
  - **Restauração isolada (`restauracao-local.ts`)** aprovada com **26 migrações** (`001`–`025`), além do roteiro completo de backup manual com `pg_dump` em `docs/backup-postgres-render.md` (antes de 11/01/2027).
  - **Ensaio de carga progressivo até 5.000 requisições simultâneas** concluído com **0 erros** (`n=5000`: 8,88 s, 563 req/s, p95 8.876 ms, RSS 360 MiB).
  - **IDs públicos do Google OAuth localizados** (`GOOGLE_OAUTH_WEB_CLIENT_ID` e `GOOGLE_OAUTH_ANDROID_CLIENT_IDS`), prontos para incluir no Render staging junto do próximo deploy (`025_operacao_avancada.sql`).

## Arquivos novos/modificados nesta sessão (além dos 24 da V4)
- `packages/shared/src/pedido/estados.ts`
- `apps/api/src/banco/migracoes/023_operacao_piloto.sql`
- `apps/api/src/banco/migracoes/024_versoes_e_qualidade.sql`
- `apps/api/src/servicos/operacao-piloto.ts`
- `apps/api/src/app.ts`
- `apps/api/src/servidor.ts`
- `apps/painel/src/paginas/Admin.tsx`
- `apps/api/test/operacao-piloto-v5.test.ts`
- `apps/api/test/cenarios-c17-c21-e-24h.test.ts`
- `HOMOLOGACAO_V5.md`
- `RETOMADA_ILOOK.md`

## Pendências externas (exigem login/decisão do Tiago)
1. **Render:** fazer login para verificar revisão/banco de `ilook-api-staging`, backup/restauração e preparar serviço/banco isolado de produção.
2. **Mercado Pago Developers:** fazer login para confirmar aplicação correta ("App Ilook" vs "Ilook"), credenciais de produção e modelo de recebimento autorizado.
3. **Google Play Console / Expo:** fazer login para conferir `com.ilook.app` e `com.ilook.entregador`, `versionCode`, certificados de assinatura, faixas e declarações.
4. **Decisões comerciais/legais pendentes:** dados públicos finais da política de privacidade, `TAXA_PAGAMENTO_ONLINE_BPS` de produção, aprovação de SLA (auto-cancelamento continua desligado).
