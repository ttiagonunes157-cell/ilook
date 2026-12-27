# Retomada da Missão iLook

- **Data:** 27/12/2026
- **Raiz:** `C:\Users\ttiag\Documents\ClaudeWorkspace\ilook`
- **Branch local:** `missao/v5-operacao-divinopolis-20261227`
- **Backup V3 anterior à V4:** `C:\Users\ttiag\.gemini\antigravity\brain\c7c2f994-3cc3-4a10-aeff-3678d26e2765\scratch\backup_v3_before_v4`
- **Pacote V5 saneado:** `C:\Users\ttiag\Documents\ClaudeWorkspace\iLook-Projeto-Completo-V5.zip`

## Última ação bem-sucedida
- **Fase 1 local 100% concluída:**
  - 159/159 testes aprovados (0 falhas, 0 pulos — incluindo `feed.test.ts` com FFmpeg portátil, `operacao-piloto-v5.test.ts` e `cenarios-c17-c21-e-24h.test.ts`).
  - TypeScript (`tsc --noEmit`) aprovado nos 4 apps + build Vite do painel aprovado.
  - Ensaio de carga local (`carga-local.ts`) aprovado até 500 requisições simultâneas com 0 erros + transcodificação FFmpeg medida em 3,5 s.
  - Pacote saneado `iLook-Projeto-Completo-V5.zip` gerado sem `.env`, bancos, chaves ou `node_modules`.
- **Fase 2 iniciada:** abertura dos painéis externos (Render, Mercado Pago Developers, Google Play Console, GitHub, Expo) no navegador integrado para login pessoal do titular.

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
