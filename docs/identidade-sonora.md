# Identidade Sonora Oficial — iLook e iLook Entregador (V5)

## Conceito e Harmonia da Marca
- **Tonalidade oficial:** **Ré Maior (D Major 9 — `D, E, F#, A, B, C#`)**, escolhida por oferecer clareza imediata nos micro-alto-falantes de smartphones (`587 Hz – 1.760 Hz`) sem agudos estridentes.
- **Motivo DNA iLook:** sequência ascendente `A4 → D5 → F#5 → A5` (descoberta, leveza e moda contemporânea).
- **Família de timbres originais (100% síntese acústica/DSP em 48 kHz estéreo, livres de royalties e de uso comercial seguro):**
  - *Warm Acoustic Marimba* (microinterações e cliente)
  - *Velvet Rhodes / Electric Piano* (confirmações, reservas e calor premium)
  - *Crystal Glass Celesta* (Rewards, pagamento aprovado e assinatura)
  - *Modern Warm Pluck + Analog Sub-Bass* (painel do lojista e alertas nítidos no trânsito para o Entregador)
  - *Studio Room Reverb discreto* + masterização FFmpeg (`highpass 38 Hz`, presença suave em `2,2 kHz`, limiter seguro em `-1,1 dBTP`).

## As 3 Propostas da Assinatura Principal
1. **Versão A — Divertida (`proposta_a_divertida_ai_luk` e `proposta_a_divertida_i_luk`):** motivo alegre em marimba + guia vocal feminino nas duas pronúncias (*"Ai-Lúk!"* e *"I-Lúk!"*).
   > *Nota de transparência:* o guia vocal desta revisão foi gerado com voz local do Windows para teste de pronúncia e ritmo. Caso você escolha a Versão A para produção pública, recomenda-se substituir apenas a trilha vocal por uma locutora humana em estúdio (3 segundos de gravação) sobre a mesma cama musical.
2. **Versão B — Premium (`proposta_b_premium`) — ★ Escolhida provisoriamente para o app:** assinatura sofisticada, minimalista e 100% livre de artefatos vocais artificiais (Rhodes + Marimba + Celesta em Dmaj9, `1,95 s`).
3. **Versão C — Energética (`proposta_c_energetica`):** ritmo sincopado moderno com personalidade fashion (`1,95 s`).

## Catálogo Completo (24 Eventos + 4 Propostas)
- **Cliente (11):** `cli_carrinho` (0,28 s), `cli_favorito` (0,32 s), `cli_pagamento_aprovado` (1,00 s), `cli_pedido_confirmado` (0,90 s), `cli_pedido_aceito` (0,80 s), `cli_saiu_entrega` (0,92 s), `cli_entregador_chegando` (1,10 s), `cli_entrega_concluida` (1,28 s), `cli_reserva_confirmada` (0,84 s), `cli_rewards_pontos` (0,78 s), `cli_rewards_nivel` (1,48 s).
- **Lojista (6):** `loja_novo_pedido` (1,95 s), `loja_lembrete_aceite` (1,18 s), `loja_nova_reserva` (0,96 s), `loja_entregador_coleta` (1,06 s), `loja_venda_concluida` (0,96 s), `loja_estoque_baixo` (0,70 s).
- **iLook Entregador (7):** `ent_nova_corrida` (2,18 s), `ent_corrida_aceita` (0,64 s), `ent_chegada_loja` (0,56 s), `ent_coleta_confirmada` (0,74 s), `ent_aproximacao_destino` (0,90 s), `ent_entrega_concluida` (1,18 s), `ent_ganhos_carteira` (0,94 s).

## Implementação nos Dois Aplicativos
- **Motor unificado:** `apps/ilook/src/sons/index.ts` (anti-sobreposição, debounce de 280 ms contra duplicidade, vibração sincronizada e respeito ao modo silencioso do SO).
- **Configurações do usuário:** `Perfil → Configurações e ajuda → Sons e vibração` (`/configuracoes-sons`, disponível nos dois apps).
- **Estúdio de demonstração sonora (somente DEV):** `/dev-sons` (protegido por `if (!__DEV__) return <Redirect href="/" />`, nunca exposto em produção).
- **Background / tela bloqueada no Android:** canais dedicados em `apps/ilook/src/avisos.ts` e arquivos `.wav` registrados no plugin `expo-notifications` em `apps/ilook/app.json` e `apps/entregador/app.json`.
- **Pacote ZIP dedicado:** `C:\Users\ttiag\Documents\ClaudeWorkspace\iLook-Identidade-Sonora-V5.zip` (contém `01-Originais-WAV/`, `02-Otimizados-Apps/` e `03-Propostas-Assinatura/`).
