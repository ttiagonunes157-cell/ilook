# API iLook — homologação

## Preparação feita no repositório

- A API é Node.js 22 + TypeScript/ESM, servida por Fastify 5.
- PostgreSQL é o banco para homologação/produção (`pg`, conexão TLS com validação do certificado). PGlite é apenas o banco local/testes. Em `staging`, `DATABASE_URL` e `CHAVE_DADOS` são obrigatórios; esta configuração Render gera a chave.
- `apps/api/Dockerfile` permite hospedar a API a partir da raiz do monorepo, pois ela importa `packages/shared`.
- `GET /saude` é liveness. `GET /pronto` consulta o PostgreSQL e responde 503 se ele não estiver acessível; configure o health check HTTP do host para `/pronto`.
- O servidor aplica cada migração SQL pendente em uma transação antes de escutar a porta. Os arquivos são `src/banco/migracoes/*.sql` e são registrados pelo nome em `migracoes`.
- `staging` mantém HSTS, CORS com allowlist, erros sem detalhes, proxy confiável configurável e rotas `/dev/*` desativadas. Pode iniciar sem credenciais Mercado Pago e sem URLs de retorno. Nesse estado não cria pagamentos nem novas assinaturas, rejeita webhooks sem segredo e não usa o provedor fictício. Credenciais de Payouts/saques são recusadas nesse ambiente.

## Limites operacionais para o piloto

Comece com **uma única instância** da API. O processo também executa a rotina de assinaturas e filas financeiras a cada minuto; múltiplas réplicas fariam cada instância executar a rotina. A aplicação ainda não tem trava distribuída nem serviço de worker separado. Mantenha também uma única versão aplicando migrações durante cada deploy.

Use um banco PostgreSQL novo e vazio para homologação. Não restaure nem copie dados de clientes. A chave `CHAVE_DADOS` é indispensável para ler documentos, telefones, endereços e dados Pix cifrados; salve uma cópia em um cofre de senhas. Perder essa chave torna esses dados irrecuperáveis.

## Deploy sugerido: Render

1. O Blueprint do repositório define o PostgreSQL e o Web Service no plano gratuito e na mesma região para a conexão privada. Use isso somente para testes temporários: o PostgreSQL gratuito expira 30 dias após a criação, tem limite de 1 GB e não oferece backups; o Web Service gratuito dorme após 15 minutos sem tráfego e pode levar cerca de um minuto para acordar. Confira limites e disponibilidade no Render antes de criar os recursos. Escolha região disponível e confirme a latência a partir do Brasil; atualmente o catálogo do Render não lista região no Brasil.
2. Conecte o repositório no painel do Render. Defina a raiz do repositório como contexto Docker, `apps/api/Dockerfile` como Dockerfile e não configure um build command adicional.
3. Defina o health check HTTP como `/pronto`. O container ou host injeta `PORT`; a API escuta em `0.0.0.0`.
4. Crie primeiro o banco de homologação e configure o `DATABASE_URL` usando a URL interna/privada fornecida pelo Render. Na conexão interna do Render, se exigir TLS, use `sslmode=require` e `DATABASE_SSL_SEM_VERIFICAR=1`: o TLS continua cifrando o tráfego, mas o certificado interno autoassinado não é validado. Para uma URL externa com certificado público confiável, deixe `DATABASE_SSL_SEM_VERIFICAR` vazio e use `sslmode=require`; prefira a conexão interna do mesmo workspace/região.
5. A API pode ser criada primeiro sem as integrações financeiras. Depois de obter o domínio HTTPS e decidir os destinos de retorno, cadastre no painel do serviço as credenciais sandbox reais do Mercado Pago e as URLs aplicáveis. Até então pagamentos e novas assinaturas ficam bloqueados e webhook sem assinatura secreta recebe 503. Use `SAQUES_PIX_HABILITADOS=0`; não configure token ou chave privada de Payouts.
6. Use a origem HTTPS do serviço criado pelo host. Configure o webhook no painel de teste do Mercado Pago e os dois retornos no ambiente do serviço, conforme a tabela abaixo. Configure também a origem da API no EAS.
7. Confira logs de inicialização, nomes das migrações aplicadas e `GET /pronto`; depois valide os webhooks apenas com contas e pagamentos de teste.

O disco local do container é efêmero. Os dados persistentes pertencem ao PostgreSQL; não dependa de arquivos locais para fotos, chaves ou estado. O projeto usa base64 no banco para algumas imagens e não tem um armazenamento externo de objetos configurado.

## Pagamentos de teste

O serviço de homologação usa o domínio abaixo. Confira os dois retornos com GET depois de implantar a versão que contém as páginas. Só configure as variáveis de retorno quando as duas páginas responderem com HTTP 200.

| Destino | Endereço de homologação | Onde configurar |
| --- | --- | --- |
| Webhook | `https://ilook-api-staging.onrender.com/webhooks/mercadopago` | Mercado Pago → App Ilook → Teste → Webhooks |
| `URL_RETORNO_CHECKOUT` | `https://ilook-api-staging.onrender.com/retorno/checkout` | Render → ilook-api-staging → Environment |
| `URL_RETORNO_ASSINATURA` | `https://ilook-api-staging.onrender.com/retorno/assinatura` | Render → ilook-api-staging → Environment |

Os retornos apenas levam o usuário de volta ao app. A API ignora parâmetros de aprovação digitados na URL. Mantenha habilitados Order (Mercado Pago), Pagamentos (legacy), Planos e assinaturas e Contestações.

- Em desenvolvimento e homologação, o cliente HTTP verifica a conta no Mercado Pago antes da primeira operação. Exige `site_id=MLB` e a marca `test_user`. Se a conferência falhar, a operação é bloqueada e a próxima faz nova tentativa.
- Em `apps/api`, execute `npm run mp:conferir -- https://ilook-api-staging.onrender.com` para conferir a conta local, a conectividade e a rejeição de avisos sem assinatura. O diagnóstico não compara os segredos nem comprova um pagamento.
- Use o simulador de teste para confirmar a entrega ao servidor. Para comprovar um Pix de ponta a ponta, crie o pedido e receba o webhook **no mesmo ambiente**. Verifique a mudança de `AGUARDANDO_PAGAMENTO` para `PAGO`. O script `mp:teste-pix` usa credenciais de demonstração e só pode ser executado contra a API local.
- Para cartão, confirme a aprovação do pagamento do pedido após o checkout. Para a mensalidade, confira a fatura aprovada e o plano ativo. Abrir o checkout ou autorizar a assinatura ainda deixa a cobrança pendente de verificação.

## Variáveis do serviço de API

Defina no painel do host, nunca em arquivo versionado:

| Variável | Uso em homologação |
| --- | --- |
| `NODE_ENV` | `staging` |
| `PORT` | Injetada pelo host; não fixar se o host fornecer uma |
| `DATABASE_URL` | URL privada do PostgreSQL exclusivo de homologação |
| `MERCADOPAGO_ACCESS_TOKEN` | Opcional na criação inicial; adicione token sandbox real no Render para habilitar chamadas de pagamento |
| `MERCADOPAGO_WEBHOOK_SECRET` | Opcional na criação inicial; adicione o segredo do webhook de teste no Render para autenticar notificações |
| `CHAVE_DADOS` | Gerada pelo Render Blueprint (`generateValue`); Base64 decodificado em 32 bytes. Preserve e faça backup seguro, pois cifrará os dados persistidos |
| `URL_RETORNO_CHECKOUT` | Opcional em staging; destino de retorno do Checkout Pro para sucesso, pendência e falha. Pode ser página controlada pela aplicação ou deep link mobile. Não é o webhook; sem ela o checkout ainda pode ser criado, mas não há destino de retorno configurado |
| `URL_RETORNO_ASSINATURA` | Opcional para iniciar o serviço; necessária para criar nova assinatura recorrente, pois é enviada como `back_url` da preapproval. Defina o destino HTTPS real depois que o app/site tiver endereço |
| `TAXA_PAGAMENTO_ONLINE_BPS` | `0` no Blueprint de staging (sem taxa adicional fictícia); produção continua exigindo valor explicitamente definido |
| `URL_PUBLICA_API` | HTTPS do host, depois de gerado; usado para formar callbacks de payout quando habilitados fora da homologação |
| `ORIGENS_PERMITIDAS` | Origens HTTPS exatas do painel web, separadas por vírgula; não é necessária para chamadas nativas dos apps |
| `PROXIES_CONFIAVEIS` | Número de proxies confirmado para o host (padrão atual: 1 em `staging`) |
| `GOOGLE_MAPS_API_KEY` | Chave do backend, restrita às APIs Maps necessárias e aos IPs de saída confiáveis, se forem estáveis |
| `DIAS_TOLERANCIA_ASSINATURA` | Tolerância da mensalidade; padrão atual 7 dias |
| `MINUTOS_CONFERENCIA_ASSINATURA` | Intervalo de reconciliação de assinatura; padrão atual 2 minutos |
| `PRAZO_REPASSE_DIAS` | Atraso adicional após a confirmação de entrega; padrão atual 0 |
| `MINUTOS_PARA_PAGAR_PIX` | Validade de cobrança Pix; padrão atual 30 minutos |
| `SAQUES_PIX_HABILITADOS` | `0`; transferências reais bloqueadas em homologação |
| `MELHOR_ENVIO_AMBIENTE` | `sandbox` em homologação |
| `MELHOR_ENVIO_CLIENT_ID`, `MELHOR_ENVIO_CLIENT_SECRET` | Só se for homologar o OAuth do Melhor Envio; sandbox |
| `MELHOR_ENVIO_REDIRECT_URI` | Callback HTTPS que será cadastrado no Melhor Envio |
| `MELHOR_ENVIO_USER_AGENT` | Nome do app e e-mail técnico real de suporte conforme exigido pelo provedor |
| `EXPO_ACCESS_TOKEN` | Opcional; apenas se notificações push seguras forem habilitadas |
| `DATABASE_CA_CERT` | Opcional; CA PEM apenas se exigida pelo provedor de PostgreSQL |
| `DATABASE_SSL_SEM_VERIFICAR` | Render interno: `1` apenas se usar TLS com certificado autoassinado. Outras URLs: deixar vazia para validar o certificado TLS |
| `PASTA_DADOS_LOCAIS` | Apenas PGlite local; não usar no host |
| `ROTAS_DEV` | Apenas desenvolvimento/teste; `staging` desativa `/dev/*` independentemente do valor |
| `MP_TESTE_EMAIL_COMPRADOR` | Apenas scripts locais de teste de assinatura; e-mail de conta compradora de teste, não precisa no serviço hospedado |

As variáveis externas omitidas do Blueprint podem ser adicionadas depois em **Render > serviço > Environment**; o Render preserva variáveis definidas no painel quando elas não aparecem no YAML. Salve/aplique a alteração para reiniciar o serviço com os novos valores.

`MERCADOPAGO_PAYOUTS_ACCESS_TOKEN`, `MERCADOPAGO_PAYOUTS_PRIVATE_KEY`, `MERCADOPAGO_PAYOUTS_WEBHOOK_URL` e `SAQUES_PIX_HABILITADOS=1` não devem ser usados em homologação. O modo de homologação rejeita configuração de transferências reais.

`DATABASE_CA_CERT` só é necessário se o provedor fornecer CA própria. `DATABASE_SSL_SEM_VERIFICAR=1` reduz a verificação TLS e deve permanecer desligada. `PASTA_DADOS_LOCAIS` é somente para PGlite local.

### `CHAVE_DADOS` gerada pelo Render

O Blueprint usa `generateValue: true`, gerando um valor aleatório no Render sem pedir um valor durante a configuração. A API decodifica Base64 e exige exatamente 32 bytes. O valor permanece associado ao serviço em deploys seguintes; não o regenere nem substitua após gravar dados. Salve uma cópia segura antes de usar dados de homologação.

## Migrações, CORS, erros e logs

- O comando de start é `npm start`; ele carrega a configuração, prepara a criptografia, conecta ao PostgreSQL, aplica migrações e só então abre o servidor.
- Se uma migração falhar, a transação da migração é revertida e o processo não abre a porta. Leia o log do deploy e corrija antes de repetir; não altere manualmente a tabela `migracoes`.
- `/saude` informa que o processo responde; `/pronto` também testa `SELECT 1` no banco sem retornar detalhes internos.
- `ORIGENS_PERMITIDAS` é uma lista de origens completas, por exemplo `https://painel.dominio-real`; não aceite `*` em staging. Apps nativos não dependem do cabeçalho CORS.
- Fastify escreve logs estruturados no stdout. Consulte os logs do host e mantenha acesso restrito; não grave tokens, chaves, conteúdo de pagamentos ou dados pessoais.
- A API responde erros internos com mensagem genérica em homologação/produção. As rotas possuem limites para tentativas e payloads; os limitadores são em memória e não substituem controles no gateway.

## Rotas principais

- Contas e sessão: `/contas/cliente`, `/contas/lojista`, `/contas/entregador`, `/sessoes`, `/eu`, `/contas/aceites`, `/contas/excluir`.
- Vitrine e geografia: `/lojas`, `/lojas/:id`, `/produtos/:id`, `/busca`, `/geografia/*`, `/localizacao`, `/favoritos`, `/enderecos`.
- Pedidos e notificações: `/pedidos`, `/notificacoes`, cupons e frete de loja.
- Loja: `/minha-loja/*` para perfil, logística, produtos, equipe, assinatura, pedidos, financeiro e relatórios.
- Entregador: `/entregador/*` para perfil/documentos, posição, ofertas, corrida, ganhos e carteira.
- Operação administrativa: `/admin/*`.
- Webhooks: `/webhooks/mercadopago`, `/webhooks/mercadopago/payouts` e `/webhooks/melhor-envio`. Payouts fica desabilitado no staging.
- Simulações `/dev/*`: apenas development/test; ausentes em staging/produção.

## Google Maps

O código usa três serviços distintos:

- Maps SDK for Android: exibe os mapas nativos dos dois apps (`react-native-maps`).
- Geocoding API: o backend converte endereço em coordenadas e guarda o resultado em cache.
- Routes API: o backend calcula distância e rota; a chave não deve sair do backend. `expo-location` obtém a posição do aparelho por meio das permissões/serviços nativos do sistema e não precisa dessa chave.

No Google Cloud Console:

1. Selecione/crie um projeto, associe faturamento e habilite `Maps SDK for Android`, `Geocoding API` e `Routes API` em **APIs e serviços > Biblioteca**.
2. Em **APIs e serviços > Credenciais > Criar credenciais > Chave de API**, crie **uma chave para cada app Android** e uma terceira para o backend.
3. Para a chave do iLook Comprador, abra a chave, em **Restrições do aplicativo** escolha **Apps Android** e adicione `com.ilook.app` com o SHA-1 da chave de assinatura usada pelo EAS no perfil `preview`. Em **Restrições de API**, escolha **Restringir chave** e selecione apenas `Maps SDK for Android`.
4. Repita para o iLook Entregador com o pacote `com.ilook.entregador` e o SHA-1 da assinatura desse projeto.
5. Para obter o SHA-1 da assinatura EAS: entre em cada pasta de app, rode `npx eas-cli credentials -p android`, selecione o perfil `preview` e consulte o certificado/keystore. Cadastre o SHA-1 exibido no Google Cloud. Se ainda não existir keystore no EAS, gere/associe um no fluxo de credenciais EAS antes de criar a restrição. Nunca faça commit do keystore.
6. Na chave do backend, em **Restrições de API**, permita somente `Geocoding API` e `Routes API`. Em **Restrições do aplicativo**, use **Endereços IP** e os IPs de saída estáticos do serviço, se o provedor oferecer. A chave fica exclusivamente no segredo `GOOGLE_MAPS_API_KEY` do backend. Não coloque essa chave em EAS.
7. Defina cotas diárias e alertas de orçamento. Alertas ajudam a monitorar, mas a cota é o controle que limita chamadas. Google Maps exige faturamento vinculado; o custo varia por SKU e recursos usados.

A chave Android ficará incorporada no APK, portanto não é um segredo: sua segurança depende das restrições Android (pacote + SHA-1) e de API. Para a publicação futura via Google Play, acrescente também o SHA-1 do certificado de assinatura do Play; para Preview basta o certificado EAS usado no Preview.

## EAS — comprador e entregador

Os projetos estão vinculados no `app.json`; cada projeto EAS tem seu próprio conjunto de variáveis. O perfil `preview` já aponta para o ambiente EAS `preview` e gera APK interno: use-o como homologação.

Em **cada projeto** (`apps/ilook` e `apps/entregador`), crie no EAS environment `preview`:

| Variável | Visibilidade sugerida | Conteúdo |
| --- | --- | --- |
| `EXPO_PUBLIC_API_URL` | Plain text | Origem HTTPS real da API, sem sufixo `/api` e sem segredo |
| `GOOGLE_MAPS_ANDROID_API_KEY` | Sensitive ou plain text | Chave Android restrita desse app; será embutida no APK, então a restrição por app/API é obrigatória |

As chaves `GOOGLE_MAPS_IOS_API_KEY` podem ser cadastradas mais tarde para iOS. Não cadastrar `DATABASE_URL`, tokens Mercado Pago, segredo do webhook, `CHAVE_DADOS` ou segredo do Melhor Envio no EAS. O app só deve receber URL pública e a chave Maps Android restrita.

Depois de criar serviço e domínio, repita os comandos na pasta de cada app, substituindo o valor da URL pelo endereço fornecido pelo host:

```powershell
npx eas-cli env:set --name EXPO_PUBLIC_API_URL --value "https://URL-HTTPS-GERADA" --environment preview --visibility plaintext
npx eas-cli env:set --name GOOGLE_MAPS_ANDROID_API_KEY --value "CHAVE-ANDROID-RESTRITA" --environment preview --visibility sensitive
```

Os valores acima são nomes de campos, não configurações válidas. Não rode os comandos antes de ter os valores reais. O perfil `preview` já está definido para APK; o perfil `development` gera dev client APK e o `production` gera AAB de loja.

## Situação antes de qualquer build

Não há domínio HTTPS de API, PostgreSQL remoto, chaves Maps nem variáveis EAS de homologação configurados no repositório. Ambos os apps ficam **bloqueados para build de homologação** até `EXPO_PUBLIC_API_URL` estar cadastrado. Para o fluxo completo, também faltam a chave Android do Maps e o serviço de API/banco em execução. Não inclua clientes reais; use dados sintéticos e contas de teste.
