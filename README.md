# Ilook

Marketplace das lojas físicas da cidade, no estilo iFood. Cores: azul e branco.

| Pasta | O que é |
|---|---|
| `apps/ilook` | **App Ilook** (Expo / React Native) para **clientes e lojistas**. No cadastro: “Quero ser cliente” ou “Quero ser lojista”. |
| `apps/api` | **Servidor (backend)**: contas, lojas, produtos e fotos, pedidos, pedido teste, aviso de pedido novo, Mercado Pago (Pix, cartão, webhook, estorno) e repasses. |
| `apps/painel` | Painel web da loja. **Ainda com dados fictícios**, não ligado ao servidor (a loja já faz tudo pelo app). |
| `packages/shared` | Regras usadas pelo app, pelo painel e pelo servidor: validações, cadastros, status do pedido, dinheiro. |
| `packages/ui` | Cores e nomes da marca. |
| `docs/` | Pagamentos com Mercado Pago, aviso de pedido novo (`notificacoes.md`) e o que veio de cada vídeo. |
| `_adiado/` | Guardado: rascunho antigo do app do entregador (substituído pelo **modo entregador** dentro do app Ilook) e o plano antigo com Asaas. |

## Como rodar no seu computador

Precisa do **Node.js 22** ou mais novo (https://nodejs.org). Use dois terminais.

### 1. Servidor (API)

```
cd apps/api
npm install
npm run semear
npm run dev
```

- `npm install` baixa as bibliotecas do servidor.
- `npm run semear` cria 3 lojas **fictícias** para testar (marcadas como fictícias no app). É opcional.
- `npm run dev` liga o servidor em http://localhost:3333.
- Sem configurar nada, ele usa um **banco embutido** (pasta `.dados-locais`) e um **Mercado Pago fictício**
  (nada é cobrado; o app mostra um aviso amarelo). Para o Mercado Pago de verdade, veja `docs/pagamentos-mercadopago.md`.

### 2. App

```
cd apps/ilook
npm install
npx expo start
```

- `npm install` baixa o Expo e as bibliotecas (as versões já estão certas para o Expo SDK 58).
- `npx expo start` abre o servidor do app. Aperte `w` para abrir no navegador, ou leia o QR code com o **Expo Go**.
- **No celular de verdade**: crie `apps/ilook/.env` com o IP do seu computador
  (`EXPO_PUBLIC_API_URL=http://192.168.0.10:3333`, modelo em `.env.example`) e rode `npx expo start` de novo.

### 3. Administrador (aprovar lojas e registrar repasses)

1. Crie uma conta no app (“Quero ser cliente”).
2. Pare o servidor (Ctrl+C) e rode, na pasta `apps/api`: `npm run tornar-admin -- seu@email.com`
   (o banco embutido só aceita um programa por vez).
3. Ligue o servidor de novo (`npm run dev`). No app, em Perfil aparece **Administração**.

### Testes automáticos

Na pasta `ilook`: `npm install` e depois `npm test` (regras compartilhadas + servidor).

## Situação

### Concluído

- **Cadastro com duas opções**: “Quero ser cliente” e “Quero ser lojista”. Quem já é cliente pode virar lojista
  pelo Perfil, sem preencher os dados de novo.
- **Modo loja dentro do app**: cadastro da loja em 7 etapas, “em análise”, **pedido teste guiado** (vídeo 5),
  abrir/fechar a loja, pedidos com os botões certos para cada etapa, produtos (ativar/pausar), financeiro.
- **Fotos**: foto de cada produto, logo e capa da loja, da galeria ou da câmera. O app recorta e reduz antes de
  enviar (produto 800 px quadrada, logo 400 px, capa 1200 px larga, JPEG); o servidor confere se é mesmo imagem
  (JPG, PNG ou WebP, até 1,5 MB) e cada loja só mexe nas suas fotos. Trocar ou apagar remove a foto antiga.
  O cliente vê logo na lista, capa e fotos na loja, foto grande no produto, na busca e no carrinho.
- **Fotos e entrega** no painel da loja: logo, capa, tempo mínimo/máximo e a taxa de entrega **fixa** ou **pela
  distância** (valor inicial, km incluídos, valor por km a mais e até quantos km entrega, com exemplos na tela).
  O cliente vê "a partir de" na loja e o valor certo no endereço dele antes de pedir; o servidor sempre refaz a conta.
  A distância é medida pelo Google Maps quando a chave está ligada (`GOOGLE_MAPS_API_KEY`); sem ela, a loja cobra a
  taxa fixa e a tela avisa.
- **Entregador no servidor**: cadastro (moto e carro exigem CNH; moto segue a lei do motofrete: 21 anos e 2 anos de
  CNH A), aprovação pelo admin, ficar disponível, posição do GPS, corridas oferecidas por perto (o raio e o valor
  crescem a cada 30 s; o acréscimo tem o limite que a loja escolher e sai da parte dela), aceitar, retirar, entregar
  com o código do cliente, ganhos e repasse. O cliente vê nome, veículo e onde o entregador está quando ele já está
  a caminho; o endereço completo só aparece para o entregador depois da retirada.
- **Repasses automáticos** pelo Mercado Pago Payouts para lojas e entregadores (fila única, sem pagar duas vezes).
- **Painel web da loja ligado ao servidor**: entrar, ver e atender pedidos (atualiza a cada 10 s), produtos, abrir e
  fechar, pedido teste e **mensalidade** (assinar no Mercado Pago e conferir o pagamento). O modo de teste com dados
  na memória continua, marcado.
- **App do cliente com movimento suave**: telas entrando em cascata, esqueleto enquanto carrega, toque que afunda
  o botão, total que pulsa quando muda, barra de andamento do pedido e confirmação de pagamento. Respeita a opção
  “reduzir movimento” do celular.
- **Aviso de pedido novo** (detalhes em `docs/notificacoes.md`): com o app aberto, a loja ouve um som, sente a
  vibração e vê a faixa “1 pedido novo”, repetindo a cada 15 s até abrir os pedidos. Com o app fechado, o
  servidor manda notificação pelo Expo quando o pagamento é aprovado (precisa do app instalado; ver “Não testado”).
- **Administração no app**: aprovar ou reprovar lojas; ver repasses a pagar com a chave Pix da loja e registrar o comprovante.
- **Servidor**: contas com senha protegida (scrypt) e sessão; uma loja só vê os pedidos dela; o cliente só vê os
  dele; preços sempre do banco; pedido teste ativa a loja; só lojas aprovadas e ativadas aparecem.
- **Mercado Pago**: Pix pela API Orders (a atual do Mercado Pago), cartão pelo Checkout Pro (o Ilook não toca no
  cartão), webhook com `x-signature` conferido e sem processar duas vezes, consulta da cobrança na API antes de
  liberar, estorno automático, Pix cancelado no Mercado Pago quando o pedido é cancelado antes de pagar, repasse
  para a loja depois da entrega. `npm run mp:conferir` confere token, assinatura e túnel antes do teste de verdade.
- **Validações** (as mesmas no app e no servidor): CPF, CNPJ com letras, CEP (ViaCEP), celular, e-mail, idade,
  senha, chave Pix no mesmo titular, dados bancários.

- **Pix com QR Code sempre**: o app desenha o QR a partir do código Pix (gerador próprio em `packages/shared/src/qrcode.ts`,
  sem biblioteca extra), com o valor, a contagem do prazo, os 3 passos e o copia e cola. O botão do checkout diz
  “Gerar QR Code Pix”.
- **Cadastro no estilo iFood**: cliente em passos curtos (e-mail → nome e celular → CPF e nascimento → senha → termos);
  loja na ordem do cadastro de parceiros do iFood (conta → endereço → CPF ou CNPJ → responsável e nome da loja →
  planos lado a lado com “Compare os benefícios” → recebimento no mesmo titular → revisão com “Editar” e 3 caixas →
  “Por favor, aguarde” → “Cadastro enviado!”). O cadastro da loja fica salvo no aparelho (sem a senha) para continuar.
- **Termos e privacidade (LGPD)**: Termos de Uso, do Lojista, do Entregador e Política de Privacidade com versão
  (`packages/shared/src/termos.ts`, **modelos para revisão de advogado**). O servidor só aceita cadastro com a versão
  atual e guarda quem aceitou, o quê, quando e de onde; texto novo → tela “Atualizamos nossos termos”.
- **Excluir minha conta** (exigência do Google Play e da App Store): pede a senha, recusa com pedido, corrida ou
  dinheiro pendente, cancela a mensalidade da loja e apaga os dados pessoais (pedidos ficam, sem os dados).
- **Modo entregador no app**: cadastro (bicicleta, moto ou carro, com os termos), análise e aprovação pelo admin,
  ficar disponível, localização (pelo navegador), corridas perto com o valor e o incentivo, corrida passo a passo
  (loja → retirada → cliente → código), desistir ou registrar problema, e “Meus ganhos”.

- **Lojas grandes, sem cadastrar peça por peça**:
  - **Importar da planilha** (painel web → “Importar produtos”): copiar do Excel ou do Google Planilhas e colar, ou mandar
    CSV. Entende colunas com nomes diferentes (Produto, Preço de venda, SKU, Tamanho, Estoque...) e preços como
    “R$ 1.234,56” ou “49.90”. Mostra a prévia com erro por linha antes de gravar. Importar de novo **atualiza pelo código**
    (preço, estoque) em vez de duplicar. Até 1.000 produtos por vez.
  - **Grade**: linhas da mesma peça em tamanhos ou cores diferentes viram **um produto só**, com uma foto para todos; tamanho
    sem estoque fica fora das opções.
  - **Fotos em lote** (painel): escolher todas as fotos de uma vez; cada arquivo acha o produto pelo nome
    (`CAM-001.jpg` → código CAM-001, ou o nome do produto). As fotos são recortadas e reduzidas antes de enviar.
  - **Foto rápida** (app): mostra um produto sem foto por vez, com nome e código grandes; fotografa e já passa para o
    próximo. Campo **Código** (SKU) no cadastro do produto.

### Testado

- **Servidor**: 54 testes automáticos com um PostgreSQL de verdade na memória, cobrindo o fluxo inteiro (cadastro →
  aprovação → pedido teste → pedido → webhook → entrega com código → repasse), cancelamentos com estorno, Pix pago
  depois de expirar, isolamento entre lojas e clientes, assinatura do webhook e o formato das chamadas ao Mercado Pago.
  E também: fotos (recusa de arquivo que não é imagem, GIF, foto grande demais; troca apaga a antiga; outra loja não
  mexe; vitrine mostra), contagem de pedidos novos, notificação só quando o pagamento é aprovado, sem repetir,
  sem endereço do cliente, celular desinstalado removido, falha do serviço de notificação não atrapalha o pedido.
  E o Mercado Pago no formato da API Orders: chamadas certas (Pix, consulta, estorno, cancelamento), tradução de
  todos os status da order, aviso do botão “Simular” respondido com 200, Mercado Pago fora do ar → 500 e reenvio.
  E ainda: entregador (cadastro, aprovação, corrida até a entrega, quem vê o quê, ganhos e repasse), taxa pela
  distância (tabela da loja, fora da área recusado, valor do app ignorado) e os ataques de `docs/seguranca.md`.
- **Regras compartilhadas**: 24 testes (inclui o QR Code igual, bit a bit, ao de outra biblioteca).
- **App**: compilado de verdade (TypeScript e versão web do Expo) e testado no navegador contra o servidor, clicando
  como uma pessoa: 24 passos certos (cadastro de lojista, aprovação, fotos de produto escolhidas na galeria,
  logo, capa e entrega, pedido teste, abrir loja, cliente vê as fotos, compra, Pix, pagamento confirmado pelo webhook,
  **alarme tocando sozinho no “celular” da loja** e repetindo até abrir os pedidos, loja atende, entrega com código,
  financeiro, repasse).
- **Painel web** no navegador contra o servidor (11/12/2026): entrar, cadastrar produto, pedido teste até “Chamar
  entregador” (loja ativada), assinar a mensalidade (simulada), abrir a loja, pedido de cliente chegando sozinho em
  até 10 s, aceitar e o cliente ver “Aceito”. Sem erros no console. O limite de tentativas de login também barrou
  logins repetidos, como deve.
- **Importação e fotos em lote** (11/12/2026, no navegador): planilha colada com grade, erro e cabeçalhos diferentes;
  4 produtos importados; 4 de 5 fotos casadas pelo nome do arquivo e enviadas; Foto rápida no app. Testes automáticos da
  leitura da planilha e da importação (prévia não grava, atualiza pelo código, código repetido recusado, limite).
- **Novidades de 11/12/2026 no navegador**: QR Code do Pix lido por leitor de verdade (OpenCV) direto da tela;
  cadastro do cliente e da loja passo a passo; tela “Atualizamos nossos termos”; excluir conta (senha errada recusada);
  modo entregador do cadastro à entrega com código (código errado recusado) e ganhos. Sem erros no console.
- **App do cliente** com as animações novas (11/12/2026), no navegador: início, loja, produto com tamanho,
  carrinho, endereço, pedido, pagamento confirmado; e a tela de entrega da loja (taxa pela distância, exemplos,
  localização pelo navegador, ajuda ao entregador). Sem erros no console.
- **ViaCEP**: consultado de verdade (CEP 35500-001 → Rua Goiás, Centro, Divinópolis/MG; CEP inexistente → erro).

### Não testado ainda

- A **distância pelo Google Maps** com uma chave de verdade (o cálculo está testado com um mapa simulado).
- **Repasse ao entregador** pelo Payouts de verdade (testado com o Payouts simulado).
- O app **num celular** (Expo Go, Android ou iPhone): só foi testado na versão web. Isso inclui **tirar foto com a
  câmera**, o recorte do seletor de fotos e a vibração.
- A **notificação com o app fechado**: o envio pelo servidor está testado com um Expo simulado, mas a entrega de
  verdade precisa do app instalado e do projeto no Expo/Firebase (passo a passo em `docs/notificacoes.md`).
- O **Mercado Pago de verdade** (modo teste): o **Pix** já foi testado (pedido nº 1034 pago pelo webhook em 6 s).
  A **mensalidade recorrente**: assinatura criada, autorizada e cobrada (R$ 79,90 aprovado) no sandbox em 10/12/2026.
  Os avisos de assinatura do Mercado Pago não chegaram; a loja é ativada pela **conferência oficial** do servidor com o
  Mercado Pago (`docs/pagamentos-mercadopago.md`, item 6). Falta testar o **pagamento de pedido no cartão**.

### Pendente

- **Advogado**: revisar os termos e a política e preencher os dados da empresa (entre colchetes).
- **GPS no celular instalado**: hoje a localização do entregador vem do navegador. No app instalado, falta instalar o
  `expo-location` (`npx expo install expo-location`) e ligar no modo entregador; sem ele, o entregador vê as corridas da cidade.
- Entrega avulsa no painel web (vídeo 3).
- Publicar o servidor (ex.: Render + PostgreSQL), domínio e HTTPS: checklist completa em `docs/producao.md`.
- Definir a tarifa online do Ilook (`TAXA_PAGAMENTO_ONLINE_BPS`) e configurar o Mercado Pago Payouts para repasses automáticos.
- Configurar Expo (EAS) e Firebase para a notificação com o app fechado e testar num celular.
- Mapa dentro do app (hoje os botões “Mapa” abrem o Google Maps) e teste na rua com entregadores de verdade.
- Confirmar com contador o modelo “Ilook recebe e repassa” e as taxas (ver `docs/pagamentos-mercadopago.md`).

## Segurança

Dados pessoais e bancários cifrados no banco (AES-256-GCM), senhas com scrypt, limites contra força bruta,
cabeçalhos de segurança e webhook assinado. 22 ataques feitos de propósito viraram testes automáticos
(`apps/api/test/seguranca.test.ts`). Detalhes e o que depende de você: `docs/seguranca.md`.

## Regras que o código segue

- Nenhuma chave no código: tudo em `.env` (modelos `.env.example`).
- Dados fictícios só em desenvolvimento e sempre marcados. Botões de teste dizem “(teste)” e não existem em produção.
- Pagamento de pedido aprovado só por webhook verificado, sem duplicar. Mensalidade da loja: webhook verificado **ou**
  conferência oficial do servidor na API do Mercado Pago (os avisos de assinatura podem não chegar), com as mesmas
  regras. Nunca pelo que o app ou o lojista diz. Nenhum dado de cartão passa pelo Ilook.
- Uma loja por pedido. A loja só vê os pedidos dela; o cliente só vê os dele.
