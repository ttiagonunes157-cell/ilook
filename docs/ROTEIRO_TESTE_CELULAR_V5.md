# Roteiro Completo de Testes nos Celulares — iLook V5 (Homologação)

**Data:** 28/12/2026  
**Revisão Git:** `a08e111` (`missao/v5-operacao-divinopolis-20261227`)  
**API Conectada:** `https://ilook-api-staging.onrender.com` (Render Live `dep-dcp4omsipgvc739j1f50` · **7/7 verde**)  
**Ambiente Financeiro:** **100% isolado em homologação** (`TAXA_PAGAMENTO_ONLINE_BPS=0`, `SAQUES_PIX_HABILITADOS=0`, `REPASSES_AUTOMATICOS_HABILITADOS=0`, Mercado Pago em modo teste — **nenhuma cobrança real**).

---

## 1. Instalação dos Dois APKs Android (Independentes do Computador)

Os dois APKs foram compilados no EAS (`profile: preview`, `distribution: internal`, assinatura Android preservada) e funcionam sozinhos no celular via internet (4G/5G/Wi-Fi), sem Expo Go e sem cabo USB.

| Aplicativo | Pacote Android | Build EAS | Link direto de instalação (APK) | Cópia local no PC |
|---|---|---|---|---|
| **iLook** (Cliente, Lojista e Admin) | `com.ilook.app` | `a05dbb65-58ac-40f8-89bd-40ac3b84b1a5` | https://expo.dev/artifacts/eas/EZ75T298D6xRJHJnym-hiwP_NefyMmkLxmfB9tvPZyk.apk | `apks-v5-homologacao/iLook-V5-Homologacao.apk` |
| **iLook Entregador** | `com.ilook.entregador` | `7459a36a-5ca2-4f46-8378-bdf70c18bc3b` | https://expo.dev/artifacts/eas/m9yaoSnsIDtnZrHKIopemlnzTPzOOcwudKP1Lm68gvU.apk | `apks-v5-homologacao/iLook-Entregador-V5-Homologacao.apk` |

- **Cartão com QR Codes para escanear com a câmera do celular:** abra `docs/INSTALAR_APKS_ILOOK_V5.html` no navegador do computador e aponte a câmera do Android para baixar direto no aparelho.
- **No Android:** se aparecer aviso *"Instalar apps desconhecidos"*, permita para o navegador (Chrome) ou Gerenciador de Arquivos. Como a assinatura é de homologação interna, o Play Protect pode perguntar *"Instalar assim mesmo"* — confirme para testes internos.

---

## 2. Pré-requisito Único para Push em Segundo Plano (FCM V1 no Expo)

- **Firebase Cloud Messaging (Spark gratuito — R$ 0):** já configurado no projeto `gifted-torus-518319-k8` (`iLook Homologacao`) com os dois pacotes `com.ilook.app` e `com.ilook.entregador`, e `google-services.json` já compilado dentro dos dois APKs.
- **Chave FCM V1 no servidor de push do Expo:** assim que você entrar na sua conta dona de `@ilook` (`tigastiago`) no painel web do Expo, vinculamos a chave JSON FCM V1 em **Credentials → Android → Service Credentials** dos dois projetos (sem recompilar os APKs!). A partir desse segundo, pushes chegam com o app minimizado, fechado e com a tela bloqueada.

---

## 3. Contas de Demonstração e Lojas Ativas na Homologação

Na API de homologação (`https://ilook-api-staging.onrender.com`), já existem **3 lojas sintéticas ativas e abertas** (com vitrine e produtos prontos para compra):
1. **Moda Exemplo** (Centro · `Camiseta básica` P/M/G R$ 49,90, `Calça jeans` 38/40/42 R$ 129,90, `Boné` R$ 39,90 · frete R$ 6,00)
2. **Pet Exemplo** (Bom Pastor · `Ração 3 kg`, `Petisco 500 g`, `Coleira` P/M/G)
3. **Presentes Exemplo** (Esplanada · `Caneca`, `Caderno`)

### Como testar os 3 papéis (Comprador, Lojista e Entregador) sem risco:
- **Conta Comprador (Celular A — app `iLook`):**
  - Crie uma conta de teste direto no app (`Perfil → Criar conta`) com um e-mail sintético (ex.: `cliente.teste1@exemplo.dev`) ou use o **Login com Google** (`ttiagonunes157@gmail.com`).
  - Para testar **Cartão de Crédito no Mercado Pago Sandbox**, utilize um comprador de teste `@testuser.com` e cartões de teste oficiais do Mercado Pago (ex.: Mastercard teste aprovado `5031 4335 6214 3882`, titular `APRO`, validade futura, CVV `123`).
- **Conta Lojista (Celular A ou Navegador — app `iLook` → `Tem uma loja?`):**
  - Cadastre uma loja de teste (ex.: *Boutique Teste Divinópolis*, cidade Divinópolis/MG), aprove-a pelo perfil Admin e cadastre uma peça com grade `P / M / G` e estoque controlado (ex.: `2 unidades no M`) para validar baixa no balcão + disputa da última peça.
- **Conta Entregador (Celular B — app `iLook Entregador`):**
  - Crie um cadastro de entregador com conta separada (ex.: `entregador.teste1@exemplo.dev`), envie fotos de teste nos documentos e aprove pelo painel Admin.

> **Importante:** nunca use CPF real de terceiros, cartões reais ou contas bancárias reais nesta etapa de homologação.

---

## 4. Roteiro Passo a Passo de Validação nos Celulares

### Fase A — Identidade Visual e Estabilidade Inicial (5 min)
1. Confira na tela inicial do Android os **dois ícones novos `iL`** (azul marinho `#011546`, e ícone monocromático no Android 13+).
2. Abra cada aplicativo 3 vezes a frio (fechando da lista de recentes): confirme a **tela de abertura (splash `#011546`)** sem cortes nem piscadas brancas.
3. Navegue pelas abas principais (`Início`, `Buscar`, `Feed`, `Carrinho`, `Favoritos`, `Pedidos`, `Perfil`) e gire o celular / aumente a fonte do Android para validar que nada sobrepõe botões.

### Fase B — Estúdio Sonoro (12 Propostas + 34 Eventos) e Preferências (10 min)
1. **Sem nem precisar fazer login**, abra `Perfil → Estúdio Sonoro (Homologação)` no **iLook** (ou o botão `Estúdio Sonoro (Homologação)` na tela inicial do **iLook Entregador**).
2. Ouça e compare as **12 propostas de assinatura sonora** (Grupos A Divertida, B Premium ★ ativa provisoriamente, C Energética e Especiais Editorial / Local / Flash).
3. Navegue pelas abas **Cliente (15)**, **Lojista (9)**, **Entregador (9)** e **Admin (1)** — confirme volume equilibrado, zero distorção e interrupção instantânea (sem dois sons sobrepostos ao tocar rápido em sequência).
4. Entre em `Perfil → Configurações e ajuda → Sons e vibração` (`/configuracoes-sons`):
   - Desative **Microinterações** → adicione peça ao carrinho → confirme silêncio.
   - Reative **Microinterações** → adicione ao carrinho e aos favoritos → confirme som suave + vibração.
   - Ative o modo silencioso do Android e teste o interruptor **Respeitar modo silencioso**.
5. **No computador:** abra `docs/ILOOK_SOUND_STUDIO.html` (100% offline com áudios embutidos) para comparar no fone ou caixa de som.

### Fase C — Notificações Push (Minimizado, Fechado e Tela Bloqueada) + Sons Personalizados (10 min)
1. No **iLook (Lojista)** e no **iLook Entregador**, toque em **Ativar notificações neste celular** e conceda a permissão do Android.
2. Em **Configurações do Android → Apps → iLook → Notificações**, confirme que os canais dedicados foram criados:
   - `Pedidos novos da loja` (`loja_novo_pedido.wav`)
   - `Lembrete de pedido aguardando aceite` (`loja_lembrete_aceite.wav`)
   - `Novas corridas (Entregador)` (`ent_nova_corrida.wav`)
   - `Atualizações de compras` (`cli_pedido_confirmado.wav`)
   - `Entregador chegando` (`cli_entregador_chegando.wav`)
   - `Ganhos e repasses` (`ent_ganhos_carteira.wav`)
3. **Teste 1 (Minimizado):** deixe o app do Lojista em segundo plano (volte à tela inicial do Android) e aprove um pedido de teste → confirme banner + som exclusivo de novo pedido + vibração.
4. **Teste 2 (Tela Bloqueada):** bloqueie a tela do celular do Entregador (online) e despache a corrida pela loja → confirme notificação visível na tela bloqueada com o toque exclusivo de corrida (`ent_nova_corrida.wav`).
5. **Teste 3 (Toque na notificação):** toque no alerta com o app fechado e confirme que o app abre direto na tela correspondente (sem duplicar avisos).

### Fase D — Fluxo Completo Comprador ↔ Loja ↔ Entregador + Pagamento Sandbox (15 min)
1. **Pedido Pix:** no Celular A (Comprador), adicione uma peça da loja de teste ao carrinho, escolha **Pix**, gere o QR Code e toque em **Copiar código Pix** (confirme som `cli_pagamento_pix_gerado`).
2. **Pedido Cartão (Sandbox):** crie um pedido escolhendo **Cartão de crédito**, toque em **Pagar com cartão** e finalize na página de teste do Mercado Pago com cartão de teste aprovado (`APRO`) — confirme retorno em `/retorno/checkout` e aprovação automática do pedido (som `cli_pagamento_aprovado`).
3. **Aceite e SLA da Loja:** no painel do Lojista (`Minha loja → Pedidos`), confirme que o alerta de novo pedido toca; aceite o pedido e marque como **Pronto** para chamar o entregador.
4. **Rastreamento GPS em Segundo Plano (Celular B — `iLook Entregador`):**
   - Toque para ficar **Disponível (Online)**, leia o aviso de privacidade e conceda **Localização → Permitir o tempo todo** (`ACCESS_BACKGROUND_LOCATION`).
   - Confirme o som `ent_online_ativado` e a notificação fixa de serviço em primeiro plano (*"iLook Entregador está online"*).
   - **Bloqueie a tela** por 1–2 minutos e movimente-se (ou verifique no painel) → confirme envio periódico de posição.
   - Aceite a corrida (`ent_corrida_aceita`) → marque **Cheguei na loja** (`ent_chegada_loja`) → digite o **PIN de retirada** da loja (`ent_coleta_confirmada`) → marque **Cheguei no cliente** (`ent_aproximacao_destino`, cliente recebe push `entregador_chegando`) → digite o **PIN de entrega de 4 dígitos** do cliente (`ent_entrega_concluida`).
   - Fique **Indisponível (Offline)** e confirme que a notificação fixa de GPS desaparece imediatamente (rastreio encerrado).
   - Confira `Meus ganhos` (inclusive o ícone de olho de privacidade ocultando saldo e valores das movimentações).

### Fase E — Controle de Estoque e Baixa Rápida no Balcão (5 min)
1. Em `Minha loja → Produtos`, selecione um produto com grade `P · M · G` (verifique a ordenação natural dos tamanhos).
2. Toque em **Registrar venda no balcão (-1)**: confirme o aviso inline no próprio card, a redução imediata do saldo e o som `loja_baixa_balcao` (e `loja_estoque_baixo` quando o saldo chegar a `<= 2`).
3. Tente comprar a mesma última unidade no app Comprador enquanto faz baixa no balcão — confirme que nunca ocorre estoque negativo nem venda duplicada.

### Fase F — Estabilidade e Desempenho (5 min)
1. Ative o **Modo Avião** durante a navegação, tente atualizar pedidos/corridas e desative o Modo Avião → confirme mensagens amigáveis sem travamento nem perda de sessão.
2. Troque entre aplicativos (WhatsApp, Câmera, iLook, iLook Entregador) e retorne → confirme ausência de tela branca, áudio duplicado ou encerramento inesperado.

---

## 5. Critérios de Aprovação Antes de Avançar para a Google Play
- [ ] Ambos os APKs instalam e abrem sem travamentos em celulares Android reais.
- [ ] Identidade sonora aprovada (definir se mantém **04 · Versão B Premium** ou troca para outra das 12 propostas).
- [ ] Push FCM validado com app minimizado, fechado e tela bloqueada nos 2 celulares.
- [ ] GPS em segundo plano atualiza em corrida e desliga ao ficar offline.
- [ ] Ciclo completo Comprador → Loja → Entregador → Entrega + Estoque validado sem inconsistências.
