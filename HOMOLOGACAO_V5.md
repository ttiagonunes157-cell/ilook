# iLook • Homologação V5 (27/12/2026)

## Resumo simples (sem termos técnicos)

- **Onde estamos:** A revisão **V4** foi conciliada na sua pasta local do Windows (`C:\Users\ttiag\Documents\ClaudeWorkspace\ilook`, branch `missao/v5-operacao-divinopolis-20261227`), preservando `.env`, `.dados-locais`, `.teste-mp` e histórico Git.
- **Fase 1 (desenvolvimento e testes locais) concluída:**
  - **FFmpeg portátil configurado** (fora do repositório) e o teste real de mídia do Feed passou sem nenhum pulo (**3/3**).
  - **Sistemas operacionais críticos e altos implementados e testados:**
    - **01 Central de emergência operacional** (`023_operacao_piloto.sql`, `/admin/emergencias`, trava de concorrência entre operadores, proteção de estornos).
    - **02 Tempo de resposta da loja / SLA** (`/admin/sla-lojas`, rotina periódica em `servidor.ts`, cancelamento automático mantido **desligado** por padrão até sua aprovação).
    - **03 Estoque balcão × app** (`POST /minha-loja/produtos/:id/baixa-balcao`, sem saldo negativo).
    - **05 Painel exclusivo do fundador** (`GET /admin/fundador`, `POST /admin/despesas`, integrado em `Admin.tsx`; teste obrigatório de R\$ 65,90 com contribuição de R\$ 2,20 validado).
    - **07 Qualidade das lojas** (`GET /admin/qualidade-lojas` e retorno privado em `GET /minha-loja/qualidade`).
    - **08 Compatibilidade e atualização obrigatória** (`024_versoes_e_qualidade.sql`, `GET /app/versao`, `PUT /admin/versoes-app/:pacote`, trava de segurança que não bloqueia o app sem versão substituta publicada).
  - **Cenários C15 a C22 e simulação de 24 horas em Divinópolis** implementados e validados em `operacao-piloto-v5.test.ts` e `cenarios-c17-c21-e-24h.test.ts`.
  - **Ensaio de carga local isolado** executado até 500 requisições simultâneas com **0 erros** e transcodificação FFmpeg medida em 3,5 s.
  - **Pacote saneado gerado:** `iLook-Projeto-Completo-V5.zip` (sem `.env`, chaves, bancos ou `node_modules`).
- **Próxima frente (Fase 2 — serviços externos no navegador integrado):** GitHub, Render (resolver 404 das 4 rotas e preparar produção isolada), Mercado Pago Developers (conferir aplicação e credenciais de produção), Expo/EAS e Google Play Console.

---

## Evidências de testes locais (27/12/2026)

| Verificação | Resultado | Observação |
| --- | --- | --- |
| API baseline V4 + restauração local | 119 pass / 0 fail (+ Feed real 3/3 com FFmpeg) | **120/120 aprovados**, 0 pulos |
| Shared + Painel + Sessão móvel | 28/28 aprovados | `packages/shared`, `apps/painel`, `scripts/sessao-mobile.test.ts` |
| Config Android (2 apps) | 2/2 aprovados | `scripts/config-android.test.mjs` |
| Suíte V5 (`operacao-piloto-v5.test.ts`) | 4/4 aprovados | Seção 19.2 (R\$ 65,90), C15, C16, C22 |
| Suíte V5 (`cenarios-c17-c21-e-24h.test.ts`) | 5/5 aprovados | Sistemas 07/08, C17, C18, C19, C20, C21 e simulação 24 h |
| **Total automatizado** | **159 pass / 0 fail / 0 skip** | **100% aprovado localmente** |
| TypeScript (`tsc --noEmit`) | 4/4 aprovados | `api`, `ilook`, `entregador`, `painel` |
| Build Vite do Painel | Aprovado (306 ms) | `apps/painel/dist` |
| Carga local isolada (`carga-local.ts`) | 0 erros até `n=500` | `n=10` p95 54 ms; `n=50` p95 165 ms; `n=100` p95 362 ms; `n=500` p95 1381 ms; recuperação `n=10` p95 25 ms; RSS 390 MiB; vídeo 10 s 540×960 em 3513 ms |
| Consulta pública Render (`verificar-staging.mjs`) | 3 de 7 em 200 / 4 em 404 | Staging ainda em `d974f9a`; faltam `/recursos`, `/google/opcoes`, `/excluir-conta`, `/privacidade` |

---

## Matriz de sistemas operacionais (seção 19.1)

| # | Sistema | Prioridade | Estado |
| --- | --- | --- | --- |
| 01 | Central de emergência operacional | Crítica | Implementado e testado localmente |
| 02 | Tempo de resposta da loja (SLA) | Crítica | Implementado e testado localmente (`auto_cancelar_vencido=false` por padrão) |
| 03 | Estoque inteligente (balcão × app) | Crítica | Implementado (manual) / ERP Microvix parcial (aguarda sandbox) |
| 04 | Prevenção de fraude | Alta | Parcial (limites de cupom, autoindicação Rewards e rate limits ativos) |
| 05 | Painel exclusivo do fundador | Alta | Implementado e testado localmente (seção 19.2 validada) |
| 06 | Análise de comportamento | Alta | Parcial (conversão/recorrência no painel + eventos Feed) |
| 07 | Qualidade das lojas | Alta | Implementado e testado localmente (visão admin + retorno privado à loja) |
| 08 | Compatibilidade e atualização obrigatória | Alta | Implementado e testado localmente (`024_versoes_e_qualidade.sql`, `/app/versao`) |
| 09 | Suporte inteligente com atendimento humano | Média | Parcial (FAQ + pós-venda; WhatsApp desativado conforme regra) |
| 10 | Recuperação de clientes | Média | Pendente (fora do bloqueio inicial até consentimento/canal oficial) |

---

## Estágio atual comprovado por componente

- **Mercado Pago (produção):** pendente de login no Mercado Pago Developers e definição do backend de produção.
- **Render (`ilook-api-staging.onrender.com`):** desatualizado (`d974f9a`), aguardando acesso ao painel para backup, conferência e deploy controlado.
- **iLook (`com.ilook.app`):** **somente local** (código, TypeScript e testes ok; sem AAB de produção nem Play Console).
- **iLook Entregador (`com.ilook.entregador`):** **somente local** (código, TypeScript e testes ok; sem AAB de produção nem Play Console).
