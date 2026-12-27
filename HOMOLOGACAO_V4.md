# iLook • homologação de 23 de dezembro de 2026

**Situação atual** A revisão local passou nos testes descritos abaixo. Os serviços externos, o funcionamento no celular e a distribuição pela Play continuam pendentes. Nenhuma cobrança, alteração no Render, ativação de faturamento, publicação ou transferência foi feita.

Origem do trabalho — cópia de `ilook.zip`, branch de origem `missao/homologacao-divinopolis-20261214`, referência `d974f9a` com alterações locais. A pasta `ilook` contém o código íntegro dessa cópia com os ajustes V4, sem diretório Git, dependências instaladas, arquivos secretos, bancos ou artefatos gerados. A pasta irmã `evidencias` reúne os resultados de testes locais e a consulta pública. Extraia separadamente para preservar as configurações e o histórico da pasta original.

## O que foi corrigido

- A exclusão verifica repasses de loja ainda não liquidados, saldo da carteira e saques em andamento antes do cancelamento de assinatura e novamente na transação. Um ganho já pago que consta no histórico não impede a exclusão.
- Saques desligados não reservam saldo. A carteira oculta o formulário quando a API não confirma a disponibilidade. O servidor ainda consulta transferências já enviadas se o provedor estiver configurado.
- Os novos repasses automáticos têm uma chave própria. **O padrão desta revisão é desligado.** Para homologação, deixar `REPASSES_AUTOMATICOS_HABILITADOS=0` e `SAQUES_PIX_HABILITADOS=0`, sem credenciais de Payouts. Antes de qualquer implantação, conferir a configuração anterior. Uma operação que dependa do envio automático precisa decidir explicitamente sobre essa mudança. Ganhos antigos fora da carteira exigem identidade e chave verificadas, sem crédito prévio da entrega.
- A API recusa ambientes desconhecidos e tokens com prefixo de teste em produção. Essa checagem não certifica credenciais reais nem o modelo de repasses.
- A página `/excluir-conta` aceita e-mail, senha iLook e confirmação explícita sem abrir sessão nova. Reutiliza o controle de tentativas, as verificações financeiras e o encerramento de sessões. A página `/privacidade` reproduz o documento compartilhado vigente, identificado como modelo. A proposta em `docs/privacidade-proposta.diff` está separada e ainda contém campos para revisão. Os aceites existentes foram preservados.
- Na tela de documentos, o Entregador mantém a foto inteira. A seleção pela web abre o seletor de arquivo. A câmera foi incluída no projeto Android do Entregador e o microfone foi removido desse aplicativo. Ambos solicitam remoção da permissão de sobreposição. O iLook principal continua com microfone para gravação de vídeo.
- Os perfis EAS separam a API conhecida de homologação da configuração de produção. Ambos aceitam `GOOGLE_SERVICES_JSON` como caminho do arquivo de cliente Android. A chave de Maps continua exigida para o build Android no EAS. Nenhuma chave foi criada, substituída ou ativada.

## Evidências desta revisão

| Verificação | Resultado |
| --- | --- |
| API, incluindo restauração local | 120 testes aprovados com PGlite e provedores de teste |
| Regras compartilhadas, painel e sessão móvel | 28 testes aprovados |
| Configuração dos dois apps Android | 2 testes aprovados |
| TypeScript | API, iLook, Entregador e painel aprovados |
| Compilação do painel | Vite concluído |
| Exportação Expo | Web e bytecode Hermes Android dos dois apps |
| Geração nativa | Prebuild Android local dos dois apps. Aviso do Expo sobre expo-system-ui e tema claro. Manifestos gerados inspecionados antes da mesclagem final |
| Chromium | Início dos dois apps, entrada do entregador, carteira com Pix indisponível e exclusão com cancelamento, senha errada, confirmação e sessão revogada |
| Render • consulta GET de 23/12 | 200 em /pronto, /retorno/checkout e /retorno/assinatura. 404 em /recursos, /google/opcoes, /excluir-conta e /privacidade |

Os 150 testes não incluem o ensaio manual de navegador. O primeiro ensaio de API teve uma falha interna do V8. Duas execuções completas posteriores passaram com `--no-wasm-tier-up`. As dependências vieram do ZIP de Windows, com binários Linux complementares apenas no ambiente de validação. Os testes do navegador usaram a API em memória com requisições interceptadas. Nenhuma conta real foi excluída. Não foram gerados arquivos AAB ou APK, nem validadas permissões no dispositivo. As imagens anexas registram a web em teste e não devem ser apresentadas como capturas Android.

## Próximos passos de publicação

1. Consultar o Play Console para cada pacote. Conferir conta, acesso às faixas, maior código de versão já usado e certificados de assinatura antes de alterar `versionCode`. Ver [fichas preliminares](docs/fichas-play-v4.md).
2. Conferir com o titular os dados públicos da empresa, atendimento, responsável pela privacidade, retenção e descarte de documentos, pedidos e backups. Completar e aprovar o texto, versionar, retirar o aviso de modelo e testar os aceites. O modelo atual não está pronto para publicação.
3. Confirmar a revisão e o banco ativos no Render, preservar a chave de dados do banco, testar uma restauração separada e revisar migrações e reversão em [operação V3](docs/operacao-v3.md). Atualizar homologação e repetir `node scripts/verificar-staging.mjs`. Verificar também o conteúdo das páginas. O teste HTTP sozinho não aprova a política de privacidade.
4. Verificar o aplicativo correto do Mercado Pago, a ativação da conta e a modalidade de recebimento autorizada. Hoje a API cobra na conta do iLook e prevê repasse posterior. Ela não implementa OAuth e split de vendedores. Evitar duplicidade entre split e repasses. Resolver a recusa anterior do Pix de teste com o provedor. Validar cartão, mensalidade, notificações, estorno e conciliação sem cobranças reais não autorizadas.
5. Revisar no Expo os dois certificados e o arquivo de cliente Firebase de cada pacote. Verificar autenticação Google, permissões de localização e câmera, mapas, notificações, coleta, entrega e conectividade em Android real. O faturamento de mapas permanece desligado. Confirmar infraestrutura de produção e revisão da operação local antes de aceitar vendas.
6. Gerar os AABs assinados com credenciais de upload existentes e comparar os manifestos finais. O perfil `teste-fechado` aponta para homologação. Para a distribuição pública gerar outro pacote no perfil `production` com a API definitiva. Completar as declarações e as etapas aplicáveis no [roteiro Play](docs/google-play-divinopolis.md).

## Repetição dos testes locais

Instalar com `npm ci` na raiz e em cada pasta de aplicativo que contém o próprio package-lock. A execução abaixo usa um shell Bash, Node 24 e descarta os bancos de ensaio. O projeto original e os arquivos privados não são necessários.

```bash
(cd apps/api && node --no-wasm-tier-up --import tsx --test --test-concurrency=3 test/*.test.ts test/restauracao-local.ts)
TSX_TSCONFIG_PATH=apps/api/tsconfig.json node --import tsx --test packages/shared/test/*.test.ts apps/painel/test/*.test.ts scripts/sessao-mobile.test.ts
node --test scripts/config-android.test.mjs
for app in api ilook entregador painel
do
  (cd "apps/$app" && node node_modules/typescript/bin/tsc --noEmit) || exit 1
done
```

O ZIP original continha dados privados. Mantenha-o em acesso restrito. Se uma credencial tiver sido compartilhada fora do ambiente autorizado, revise-a no provedor. Preserve a chave de criptografia do banco existente.
