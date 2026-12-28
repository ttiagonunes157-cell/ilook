# Identidade Sonora Oficial — iLook e iLook Entregador (V5)

## Conceito e Harmonia da Marca
- **Tonalidade oficial:** **Ré Maior 9 (`Dmaj9` — `D, E, F#, A, B, C#`)**, escolhida por oferecer clareza imediata nos alto-falantes de smartphones (`587 Hz – 1.760 Hz`) sem frequências estridentes.
- **Motivo DNA iLook:** sequência ascendente `A4 → D5 → F#5 → A5` (descoberta, leveza e moda contemporânea).
- **Produção 100% original e liberada para uso comercial:** síntese acústica/DSP dedicada em 48 kHz estéreo (*Warm Marimba*, *Velvet Rhodes*, *Crystal Celesta*, *Modern Pluck*, *Karplus-Strong Nylon Guitar*, *Analog Sub-Bass*) + vozes femininas naturais geradas localmente pelo modelo neural open-source **Kokoro-82M (Apache-2.0)** (*Heart* e *Bella*) com processamento vocal limpo (sem timbre robótico) e ducking musical.

## Avaliação Individual das 12 Propostas de Assinatura Sonora

| # | Arquivo / Proposta | Grupo | Duração | Nota | Avaliação Individual |
|---|---|---|---|---|---|
| 01 | `prop_01_divertida_ai_luk` | A — Divertida | 2,10 s | **9,3 / 10** | Marimba alegre + voz natural (*Kokoro Heart*) em **"Ai-Lúk!"** com sorriso na pronúncia e ducking musical. Alta memorização. |
| 02 | `prop_02_divertida_i_luk` | A — Divertida | 2,10 s | **9,4 / 10** | Mesma cama contagiante + pronúncia brasileira direta **"I-Lúk!"**. Mais intuitiva para o público geral; zero sensação robótica. |
| 03 | `prop_03_divertida_instrumental` | A — Divertida | 1,85 s | **9,0 / 10** | Leve, solar e sem voz — excelente resistência à fadiga em dezenas de repetições por dia. |
| 04 | `prop_04_premium_instrumental` | **B — Premium ★** | 1,95 s | **9,6 / 10 ★** | **Adotada provisoriamente nos APKs:** Rhodes aveludado + marimba de vidro + celesta em Dmaj9. Transmite confiança de moda/boutique com altíssima nitidez em qualquer celular. |
| 05 | `prop_05_premium_ai_luk` | B — Premium | 2,15 s | **9,2 / 10** | Cama sofisticada da B com voz aveludada (*Kokoro Bella*) em **"Ai-Lúk"**. Ótima para abertura de vídeos, Reels e campanhas. |
| 06 | `prop_06_premium_i_luk` | B — Premium | 2,15 s | **9,3 / 10** | Elegante e natural na pronúncia **"I-Lúk"** — forte candidata caso queira unir requinte com assinatura falada. |
| 07 | `prop_07_energetica_instrumental` | C — Energética | 1,95 s | **9,4 / 10** | Vice-líder geral: groove sincopado moderno com pluck e sub-bass que atravessa barulho de loja e rua sem irritar. |
| 08 | `prop_08_energetica_ai_luk` | C — Energética | 2,10 s | **9,2 / 10** | Groove da C + voz vibrante **"Ai-Lúk!"** sobre a virada. Forte presença para alertas de loja movimentada. |
| 09 | `prop_09_energetica_i_luk` | C — Energética | 2,10 s | **9,3 / 10** | Direta, rítmica e fácil de reconhecer à distância na pronúncia **"I-Lúk!"**. |
| 10 | `prop_10_fashion_minimal` | Especial — Editorial | 1,42 s | **9,1 / 10** | Dedilhado cristalino de harpa/nylon com estalo orgânico sutil. Ultra-chic para abertura de aplicativo e marca editorial. |
| 11 | `prop_11_calor_mineiro` | Especial — Local | 1,88 s | **9,3 / 10** | Violão nylon acústico (síntese física Karplus-Strong) + marimba calorosa. Conecta tecnologia ao acolhimento das lojas locais de Divinópolis. |
| 12 | `prop_12_assinatura_flash` | Especial — Curta | 1,12 s | **9,2 / 10** | Versão compacta do DNA de 4 notas, ideal para notificações push frequentes sem cansar o usuário. |

## Catálogo Completo — 34 Eventos Sonoros Exclusivos
- **Aplicativo do Cliente (15):** `cli_carrinho`, `cli_favorito`, `cli_pagamento_aprovado`, `cli_pedido_confirmado`, `cli_pedido_aceito`, `cli_saiu_entrega`, `cli_entregador_chegando`, `cli_entrega_concluida`, `cli_reserva_confirmada`, `cli_rewards_pontos`, `cli_rewards_nivel`, `cli_busca_foto_encontrada`, `cli_cupom_aplicado`, `cli_pagamento_pix_gerado`, `cli_erro_aviso`.
- **Painel do Lojista (9):** `loja_novo_pedido` *(assinatura principal)*, `loja_lembrete_aceite` *(SLA 2/5 min)*, `loja_nova_reserva`, `loja_entregador_coleta`, `loja_venda_concluida`, `loja_estoque_baixo`, `loja_baixa_balcao`, `loja_pedido_cancelado`, `loja_repasse_recebido`.
- **iLook Entregador (9):** `ent_nova_corrida` *(toque exclusivo de trânsito)*, `ent_corrida_aceita`, `ent_chegada_loja`, `ent_coleta_confirmada`, `ent_aproximacao_destino`, `ent_entrega_concluida`, `ent_ganhos_carteira`, `ent_online_ativado`, `ent_pin_confirmado`.
- **Admin / Central de Emergência (1):** `admin_alerta_emergencia`.

## Estúdio Interativo e Implementação nos Apps
- **Estúdio HTML offline autônomo:** `docs/ILOOK_SOUND_STUDIO.html` (áudios embutidos — abre direto no navegador sem depender de servidor ou extração).
- **Motor unificado nos dois apps:** `apps/ilook/src/sons/index.ts` (46 faixas, anti-sobreposição, debounce de 280 ms, vibração sincronizada e respeito ao modo silencioso).
- **Configurações do usuário:** `Perfil → Configurações e ajuda → Sons e vibração` (`/configuracoes-sons`).
- **Acesso ao Estúdio Sonoro nos APKs de homologação:** controlado por `ESTUDIO_SONS_ATIVO = __DEV__ || process.env.EXPO_PUBLIC_STUDIO_SONS === '1'`.
  - **`preview` (APKs de homologação):** `EXPO_PUBLIC_STUDIO_SONS="1"` → botão acessível em Perfil (inclusive visitante), Configurações de Sons e tela de entrada do Entregador.
  - **`teste-fechado` e `production`:** `EXPO_PUBLIC_STUDIO_SONS="0"` → rota `/dev-sons` redireciona para `/` e botões ficam ocultos.
- **Notificações Android (minimizado e tela bloqueada):** canais dedicados (`pedidos`, `lembrete_loja`, `corridas`, `ganhos`, `compras`, `entregador_chegando`) em `apps/ilook/src/avisos.ts`, roteados automaticamente pelo servidor em `apps/api/src/avisos/push.ts`, com arquivos `.wav` empacotados via plugin `expo-notifications`.
- **Pacote ZIP dedicado:** `C:\Users\ttiag\Documents\ClaudeWorkspace\iLook-Identidade-Sonora-V5.zip` (inclui `ILOOK_SOUND_STUDIO.html`, `01-Originais-WAV/`, `02-Otimizados-Apps/`, `03-Propostas-Assinatura/` e `README-IDENTIDADE-SONORA.md`).
