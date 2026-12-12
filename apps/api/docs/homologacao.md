# API iLook — homologação

## Preparação feita no repositório

- A API é Node.js 22 + TypeScript/ESM, servida por Fastify 5.
- PostgreSQL é o banco para homologação/produção (`pg`, conexão TLS com validação do certificado). PGlite é apenas o banco local/testes. Em `staging`, `DATABASE_URL` e `CHAVE_DADOS` são obrigatórios.
- `apps/api/Dockerfile` permite hospedar a API a partir da raiz do monorepo, pois ela importa `packages/shared`.
- `GET /saude` é liveness. `GET /pronto` consulta o PostgreSQL e responde 503 se ele não estiver acessível; configure o health check HTTP do host para `/pronto`.
- O servidor aplica cada migração SQL pendente em uma transação antes de escutar a porta. Os arquivos são `src/banco/migracoes/*.sql` e são registrados pelo nome em `migracoes`.
- `staging` mantém HSTS, CORS com allowlist, erros sem detalhes, proxy confiável configurável e rotas `/dev/*` desativadas. Usa integrações externas reais configuradas com credenciais de teste. Credenciais de Payouts/saques são recusadas nesse ambiente.

## Limites operacionais para o piloto

Comece com **uma única instância** da API. O processo também executa a rotina de assinaturas e filas financeiras a cada minuto; múltiplas réplicas fariam cada instância executar a rotina. A aplicação ainda não tem trava distribuída nem serviço de worker separado. Mantenha também uma única versão aplicando migrações durante cada deploy.

Use um banco PostgreSQL novo e vazio para homologação. Não restaure nem copie dados de clientes. A chave `CHAVE_DADOS` é indispensável para ler documentos, telefones, endereços e dados Pix cifrados; salve uma cópia em um cofre de senhas. Perder essa chave torna esses dados irrecuperáveis.

## Deploy sugerido: Render

1. Crie um PostgreSQL pago e um Web Service no **mesmo workspace e região** para a conexão privada. Escolha região disponível e confirme a latência a partir do Brasil; atualmente o catálogo do Render não lista região no Brasil.
2. Conecte o repositório no painel do Render. Defina a raiz do repositório como contexto Docker, `apps/api/Dockerfile` como Dockerfile e não configure um build command adicional.
3. Defina o health check HTTP como `/pronto`. O container ou host injeta `PORT`; a API escuta em `0.0.0.0`.
4. Crie primeiro o banco de homologação e configure o `DATABASE_URL` usando a URL interna/privada fornecida pelo Render. Na conexão interna do Render, se exigir TLS, use `sslmode=require` e `DATABASE_SSL_SEM_VERIFICAR=1`: o TLS continua cifrando o tráfego, mas o certificado interno autoassinado não é validado. Para uma URL externa com certificado público confiável, deixe `DATABASE_SSL_SEM_VERIFICAR` vazio e use `sslmode=require`; prefira a conexão interna do mesmo workspace/região.
5. Cadastre os segredos diretamente no painel do host. Use `NODE_ENV=staging`, `SAQUES_PIX_HABILITADOS=0` e somente credenciais sandbox do Mercado Pago. Não configure token ou chave privada de Payouts.
6. O endereço HTTPS do serviço é criado pelo host. Depois que ele existir, use-o no painel do Mercado Pago como `https://<endereço-gerado>/webhooks/mercadopago`, nos callbacks aplicáveis e no EAS. Não substitua `<endereço-gerado>` por um valor inventado.
7. Confira logs de inicialização, nomes das migrações aplicadas e `GET /pronto`; depois valide os webhooks apenas com contas e pagamentos de teste.

O disco local do container é efêmero. Os dados persistentes pertencem ao PostgreSQL; não dependa de arquivos locais para fotos, chaves ou estado. O projeto usa base64 no banco para algumas imagens e não tem um armazenamento externo de objetos configurado.

## Variáveis do serviço de API

Defina no painel do host, nunca em arquivo versionado:

| Variável | Uso em homologação |
| --- | --- |
| `NODE_ENV` | `staging` |
| `PORT` | Injetada pelo host; não fixar se o host fornecer uma |
| `DATABASE_URL` | URL privada do PostgreSQL exclusivo de homologação |
| `MERCADOPAGO_ACCESS_TOKEN` | Token de teste da aplicação/conta de teste |
| `MERCADOPAGO_WEBHOOK_SECRET` | Segredo do webhook de teste do Mercado Pago |
| `CHAVE_DADOS` | Base64 de 32 bytes, gerada localmente e guardada fora do Git |
| `URL_RETORNO_CHECKOUT` | Página HTTPS válida que continue o fluxo do comprador |
| `URL_RETORNO_ASSINATURA` | Página HTTPS válida para retorno da autorização de assinatura |
| `TAXA_PAGAMENTO_ONLINE_BPS` | Decisão explícita em pontos-base; ainda pendente de definição do negócio |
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

`MERCADOPAGO_PAYOUTS_ACCESS_TOKEN`, `MERCADOPAGO_PAYOUTS_PRIVATE_KEY`, `MERCADOPAGO_PAYOUTS_WEBHOOK_URL` e `SAQUES_PIX_HABILITADOS=1` não devem ser usados em homologação. O modo de homologação rejeita configuração de transferências reais.

`DATABASE_CA_CERT` só é necessário se o provedor fornecer CA própria. `DATABASE_SSL_SEM_VERIFICAR=1` reduz a verificação TLS e deve permanecer desligada. `PASTA_DADOS_LOCAIS` é somente para PGlite local.

### Gerar `CHAVE_DADOS` no Windows

Em PowerShell, dentro de `apps/api`, gere e copie o resultado diretamente para o gerenciador de segredos do host. Não o cole em chat, terminal compartilhado, Git ou `apps/api/.env` versionado:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

Guarde uma cópia segura antes de subir dados; esta chave deve permanecer a mesma ao longo da vida do banco.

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
