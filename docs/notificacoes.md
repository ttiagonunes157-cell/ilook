# Aviso de pedido novo (som e notificação)

A loja não pode perder pedido. O Ilook avisa de duas formas.

## 1. Alarme dentro do app (já funciona)

- Enquanto houver pedido **pago esperando a loja aceitar**, o app da loja **toca um som, vibra** e mostra a faixa
  **“1 pedido novo · Ver pedidos”**. Ele repete a cada 15 segundos até a loja abrir a tela de pedidos.
- Funciona no navegador, no Expo Go e no app instalado, **desde que o app esteja aberto**.
- No iPhone ele toca mesmo no modo silencioso, porque é um alarme de trabalho.
- O som é próprio do Ilook (`apps/ilook/assets/sons/pedido-novo.wav`), sem direitos de terceiros.
  Para trocar, ponha outro `.wav` com o mesmo nome.
- No painel da loja há o botão **“Testar o som”** para conferir o volume.

Como funciona: o app pergunta ao servidor a cada 15 s (`GET /minha-loja/novos`). Pedido teste não conta.

## 2. Notificação no celular com o app fechado (pronta no código, falta configurar)

Quando o Mercado Pago confirma o pagamento (webhook), o servidor manda uma notificação **“Novo pedido nº X”**
para todos os celulares da loja, pelo serviço gratuito do Expo. O texto traz os itens e o valor e **não traz o
endereço nem o nome do cliente**.

Ela **não funciona** no navegador, no **Expo Go** nem em simulador. O painel da loja mostra o motivo.
Para ligar, é preciso uma **versão instalada do app** (development build) ligada a um projeto do Expo:

### Passo a passo (Android)

1. Crie uma conta grátis em https://expo.dev.
2. Na pasta `apps/ilook`:
   - `npx eas-cli login`: entra na sua conta do Expo.
   - `npx eas-cli init`: cria o projeto no Expo e grava o `projectId` no `app.json`.
     É assim que o app sabe para qual projeto pedir o “endereço” do celular.
3. **Firebase** (é o Google que entrega a notificação no Android):
   - Em https://console.firebase.google.com crie um projeto e adicione um app Android com o pacote `com.ilook.app`.
   - Baixe o `google-services.json`, ponha em `apps/ilook/` e acrescente no `app.json`, dentro de `"android"`:
     `"googleServicesFile": "./google-services.json"`. Esse arquivo pode ir para o Git: só tem identificadores públicos.
   - Em Configurações do projeto > Contas de serviço, clique em **Gerar nova chave privada**. Isso baixa um JSON.
     **Esse JSON é secreto: não ponha no Git.**
   - `npx eas-cli credentials`: escolha Android > Google Service Account >
     “FCM V1 service account key” e envie esse JSON. Ele fica guardado no Expo, não no código.
4. Gere o app instalável de desenvolvimento:
   - `npx expo install expo-dev-client`: adiciona o “modo desenvolvimento” ao app instalado.
   - `npx eas-cli build --profile development --platform android`: o Expo monta o APK na nuvem e mostra um link
     para instalar no celular.
5. Instale o APK, rode `npx expo start` no computador e abra o app instalado (não o Expo Go).
6. Entre como lojista com a loja já ativada e **permita as notificações**. O painel deve mostrar
   “Notificação no celular ligada”.

### iPhone

Precisa da conta paga de desenvolvedor da Apple (Apple Developer Program). No primeiro `eas-cli build` para iOS,
responda “sim” para configurar as notificações. O Expo cria a chave da Apple.

### Teste de verdade

Com o app instalado e a notificação ligada, **feche o app**. Em outro aparelho, faça um pedido na loja e pague
(em desenvolvimento, pelo botão “Simular pagamento aprovado (teste)”). A notificação deve chegar em alguns segundos.
Tocar nela abre a tela de pedidos.

### Opcional: push seguro

Se você ativar **“Enhanced Security for Push Notifications”** na conta do Expo, crie um token de acesso no
expo.dev e ponha em `EXPO_ACCESS_TOKEN` no `.env` do servidor (`apps/api`). Sem isso, deixe vazio.

## O que o servidor guarda

- Tabela `aparelhos_push`: o token do Expo de cada celular e de quem ele é. Ao **sair da conta**, o app apaga
  o token do celular. Se o app for desinstalado, o Expo responde `DeviceNotRegistered` e o servidor apaga o token sozinho.
- Se o serviço de notificação falhar, o pedido **continua pago normalmente**. O alarme do app continua valendo.

Fontes: https://docs.expo.dev/push-notifications/push-notifications-setup/ e https://docs.expo.dev/push-notifications/fcm-credentials/
