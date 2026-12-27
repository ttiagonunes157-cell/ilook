# iLook • Entrega para homologação das quatro novas funcionalidades

13 de dezembro de 2026 · Base d974f9a · Alterações locais, sem publicação

## Decisão de lançamento

Há uma versão integrada para testes. A próxima etapa é validar uma cópia de homologação e aparelhos físicos com as funcionalidades ligadas individualmente. A versão atual do Render permanece separada. Não foram feitos push, deploy, APK, AAB, contratação, transferência ou pagamento real.

O [plano e auditoria inicial](estrategia-implementacao.md) registra as decisões anteriores à alteração. Os quatro módulos foram adicionados ao app iLook, que já concentra comprador, lojista e administrador. Os novos controles administrativos ficam no app. O painel web separado passou na checagem de tipos, sem novas telas nele. O entregador continua utilizando os fluxos existentes.

| Recurso | O que já se pode testar localmente | Principal limite |
| --- | --- | --- |
| [Reserve e Experimente](reservas.md) | Configuração por loja, horários, capacidade, opção, estoque, aprovação, lembretes, QR, código manual, visita, venda presencial e devolução de saldo | A leitura por câmera, a entrega de push e os bloqueios com várias conexões de PostgreSQL ainda requerem homologação |
| [Encontre pela Foto](busca-visual.md) | Câmera, galeria, prints, recorte, regiões sugeridas, filtros, catálogo, alternativas e carrinho | Usa cor, forma e textura. As regiões são sugestões. Estilo e tipo usam pistas do catálogo e precisam ser avaliados com fotos reais |
| [iLook Feed](feed.md) | Vídeo vertical com áudio, salvos, comentários, lojas, moderação, busca por produto, carrinho, reserva, gestão de vídeos e oito métricas | MP4 progressivo. Ainda não há HLS adaptativo, fila externa ou CDN. A edição da capa ocorre no envio |
| [iLook Rewards](rewards.md) | Pontos, indicação, níveis, campanhas, cupons exclusivos, extrato, análise de risco, reversões e administração | O administrador precisa configurar campanhas e lojas. Cashback, saques de pontos e descontos de frete financiados permanecem desligados |

### Integração validada

O teste da API usou uma foto sintética e um MP4 gerado pelo FFmpeg. A busca encontrou o produto do lojista. O filtro do Feed recuperou o vídeo vinculado à peça. A reserva reduziu o estoque daquela variação de duas unidades para uma e o cancelamento repôs a unidade. Uma compra pelo vídeo ignorou o preço enviado pelo cliente e usou os R$ 39,90 do catálogo. A aprovação do pagamento de teste manteve o saldo em zero. O comprador confirmou a retirada e recebeu os 12 pontos definidos apenas pela campanha desse teste. A venda apareceu no relatório da loja e o estoque terminou com uma unidade.

### Correções relevantes

- Uma recusa de pedido de ativação podia aumentar estoque sem que houvesse débito. O teste de regressão inclui uma peça reservada.
- Ao interromper novas reservas, o cliente e a loja ainda conseguem resolver pendências existentes. Uma visita com presença confirmada exige encerramento pela loja.
- A API valida a sessão antes de carregar os uploads e mantém o corpo bruto apenas para o webhook logístico que usa a assinatura sobre os bytes originais. O parser protegido do Fastify voltou a validar os objetos JSON.
- Corrigida a contagem de vídeos ignorados em menos de um segundo. Foram acrescentados controles de desbloqueio e exclusão de lojas fictícias nos fluxos novos. A atribuição de vídeo não modifica o valor financeiro.
- O Git já ignorava a pasta local de testes de pagamento. O Docker agora também a exclui e copia apenas as fontes, a configuração TypeScript e os pacotes necessários.
- A confirmação da mensalidade verifica evidências do pagamento e trata valor ou moeda ausentes, estados inconsistentes, pausa, cancelamento, notificações repetidas e criação simultânea de links. A regra de tolerância permanece em sete dias. Referências do Mercado Pago para [faturas de assinatura](https://www.mercadopago.com.br/developers/pt/reference/online-payments/subscriptions/get-authorized-payment/get) e [gestão de assinaturas](https://www.mercadopago.com.br/developers/pt/docs/subscriptions/subscription-management).

## Pagamento por cartão e recorrência

A consulta ao ambiente de homologação confirmou a preferência e as três URLs de retorno do pedido de cartão de teste nº 1002 de R$ 45,90. No último GET, ele ainda estava em `AGUARDANDO_PAGAMENTO`, sem pagamento registrado. O prazo local do link terminou em 13/12/2026 às 06h08 de Brasília. Não utilizar o link vencido nem interpretar o retorno do navegador como pagamento.

O script `apps/api/src/scripts/teste-render.ts` é para o operador local em ambiente de testes. Em `apps/api`, `node --import tsx src/scripts/teste-render.ts conferir` consulta o pedido e os pré-requisitos, sem criar pedido novo. Requer a configuração local de teste e a sessão guardada na pasta ignorada. Nunca encaminhe essa pasta ou seus links por chat. O modo `cartao` preserva o pedido anterior e não renova automaticamente links vencidos. Antes de repetir o teste, conferir o pedido anterior e sua conciliação, usar um novo checkout de teste e concluir a etapa interativa com o comprador de teste, conforme [as instruções do Mercado Pago](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-preferences/integration-test/test-purchases).

O usuário de teste atual ainda não possui loja própria de homologação para mensalidade. O modo `assinatura` exige uma loja dedicada de teste aprovada, confere a autorização e salva o link somente na pasta local. O modo `conciliar-assinatura` solicita atualização da assinatura ao servidor. A preparação dessa loja no Render, a autorização do cartão no ambiente de testes e a validação dos webhooks de recorrência em uma execução nova permanecem pendentes. O Pix verificado anteriormente não comprova esses dois fluxos.

## Banco, dependências e ambiente

| Migração | Principais estruturas |
| --- | --- |
| `018_reservas.sql` | Agenda, produtos elegíveis, reservas, histórico, confirmações, limites e notificações |
| `019_busca_visual.sql` | Descritores versionados, processamento do catálogo e índice parcial para fotos |
| `020_feed.sql` | Publicações, arquivos, produtos, comentários, reações, preferências, histórico, bloqueios, denúncias e atribuição de pedidos |
| `021_rewards.sql` | Contas, níveis, campanhas, indicação, pontos, cupons, auditoria e estruturas inativas de cashback |

A API usa Fastify, PostgreSQL e migrações SQL ao iniciar. Inclui `sharp` para imagem e FFmpeg no Docker para recodificar vídeos e capas. O app Expo 58 adiciona `expo-camera`, `expo-video`, `expo-file-system` e `expo-haptics`. Mantém seletor e editor de imagens, áudio, localização, notificações e roteamento existentes. Os lockfiles registram as versões. Permissões de câmera, gravação e localização devem aparecer no momento de uso. Não foi adicionado provedor de IA, novo segredo público, serviço de armazenamento ou integração paga. Somente o servidor chama o provedor financeiro.

| Variável da API | Padrão fora de testes | Efeito |
| --- | --- | --- |
| `ILOOK_RESERVAS` | `0` | `1` permite configurar e abrir novas reservas |
| `ILOOK_BUSCA_FOTO` | `0` | `1` ativa indexação e busca privada |
| `ILOOK_FEED` | `0` | `1` libera vídeos e gestão |
| `ILOOK_REWARDS` | `0` | `1` libera o programa de pontos |
| `FFMPEG_PATH` | Sem valor | Caminho opcional do executável local. No contêiner usa o PATH |

`GET /recursos` informa as disponibilidades. A chave lógica `cashback` é sempre falsa e o banco impede ativar políticas financeiras. Liberar dinheiro exigiria regras, aprovação e alteração específica de código. As integrações usam as variáveis existentes do [guia de homologação](../apps/api/docs/homologacao.md), inclusive `NODE_ENV=staging`, banco, chave de dados e `SAQUES_PIX_HABILITADOS=0`. O app consulta `EXPO_PUBLIC_API_URL`. A chave Android do Maps continua separada no EAS e não é necessária para comparar fotos no servidor. Não preencher nenhuma chave no Git.

## Verificações realizadas

| Verificação | Resultado observado |
| --- | --- |
| Reaplicação das migrações e desativação dos recursos | 018 a 021 registradas. Segunda execução sem novas alterações. Com todas as flags desligadas, `/pronto` devolveu 200 e rotas de Feed, Rewards e busca devolveram 404. As visitas já abertas mantêm o encerramento |
| API com PGlite isolado e FFmpeg, `node --import tsx --test --test-concurrency=2 --test-reporter=spec test/*.test.ts` em `apps/api` | 86 aprovados, zero falhas e zero pulados na última execução completa |
| `node --import tsx --test ../../packages/shared/test/*.test.ts` a partir de `apps/api` | 24 aprovados, zero falhas e zero pulados |
| `npm run typecheck` em `apps/api`, `apps/ilook` e `apps/entregador` | Aprovados |
| `tsc --noEmit` do painel web | Aprovado |
| Exportação Expo do comprador para web e Android, com dotenv desativado | 1.160 módulos na web e 1.499 no Android. Valida o empacotamento do JS. Não instala nem assina o aplicativo |
| Navegador Edge com API em memória, três telas de 390 px | Conferidas reprodução, folha de compra, preço, entrega, adição ao carrinho, retorno ao vídeo, controle de economia e exigência de login na foto e no Rewards. O texto de boas-vindas de ambas as áreas foi refinado após essa inspeção |
| Regressão e falhas | Inclui concorrência simulada no PGlite, retorno e repetição de eventos, estorno, QR, estoque, permissões, mídia inválida, falha do processamento visual e retomada de trechos HTTP |

Os 110 testes são a soma das duas suítes. Os testes por módulo já estão nessa contagem. O checkout desse teste integrado usa o cliente de pagamentos local. A verificação no Render foi separada. A máquina não disponibilizou Docker CLI para construir a imagem. O teste local de vídeo utilizou um executável temporário somente com conteúdo gerado para teste. A imagem Debian, o PostgreSQL remoto com duas conexões e o consumo em celular intermediário continuam sem medição.

## Próxima implantação, somente após autorização

1. Revisar os arquivos abaixo e as [estimativas de custo](custos-catalogo.md). Confirmar expiração do banco de homologação e capacidade para upload. Usar base com dados sintéticos e testar restauração em uma cópia isolada antes das migrações.
2. Instalar com `npm ci` nas pastas de API e app, mantendo os pacotes opcionais de plataforma do Sharp. Rodar novamente os testes com FFmpeg disponível. Na raiz, em máquina com Docker, validar `docker build -f apps/api/Dockerfile -t ilook-api:homologacao .`. Confirmar a leitura das migrações e do arquivo de municípios no contêiner.
3. Somente com autorização de publicação, enviar a revisão aprovada e iniciar deploy manual para homologação com uma instância e as quatro flags desligadas. Não trocar o webhook, credenciais ou domínio existentes. Conferir logs de migração, `GET /pronto`, `GET /recursos` e ausência de rotas de desenvolvimento.
4. Ativar um módulo por vez, na ordem reservas, foto, Feed e Rewards. Usar uma loja comum de cadastro sintético no banco isolado, com estoque e foto próprios. Marcação fictícia é reservada ao catálogo de demonstração e à ferramenta de teste financeiro. Usar contas separadas de lojista, comprador e administração.
5. Revisar memória, CPU, latência, espaço no banco, tráfego, erros de conversão, fila de denúncias e atraso de rotinas. Em falha, desativar o recurso afetado, reiniciar, preservar as tabelas e resolver visitas e benefícios em aberto. Não desfazer migrações apagando registros.

## Checklist de publicação

- [ ] Validar concorrência em conexões PostgreSQL independentes, venda da última unidade e queda durante transação.
- [ ] Testar aparelho Android intermediário, memória, aquecimento, 4G instável, modo avião, troca de abas, tela bloqueada, app em segundo plano, áudio, movimento reduzido, fonte ampliada e leitor de tela.
- [ ] Testar QR físico, permissões negadas, GPS, gravação, galeria, capturas de tela, câmera, upload interrompido, notificações push e deep links. Repetir em iOS antes de publicar nesse sistema.
- [ ] Avaliar busca com fotos autorizadas e catálogo representativo. Medir acertos nas primeiras posições, casos sem correspondência e latência. Não anunciar reconhecimento semântico ou precisão ainda não medida.
- [ ] Homologar o pagamento de cartão e a recorrência com notificações assinadas, rejeição, cancelamento, reenvio e devolução. Não liberar saques nem transferências nesta etapa.
- [ ] Aprovar campanhas e financiamento dos cupons, regras de moderação e direitos de imagem. Revisar retenção, privacidade, consentimento, exclusão de conta e declarações nas lojas de aplicativos com os responsáveis antes da publicação.
- [ ] Aferir orçamento e capacidade. Antes de escalar, isolar conversão de arquivos, adotar armazenamento e distribuição de mídia adequados e limites compartilhados entre instâncias.
- [ ] Autorizar separadamente a geração de APKs e a entrega a testadores. Somente após homologação aprovar AAB e produção.

## Inventário desta etapa

As alterações anteriores em GPS, variáveis de exemplo dos apps e configuração EAS foram preservadas. Os arquivos `apps/ilook/app.json` e `apps/ilook/src/api/index.ts` já tinham alterações locais antes desta etapa e também receberam mudanças para os novos fluxos. Não houve mudança funcional no app do entregador nesta etapa.

### Arquivos novos

- `apps/api/src/banco/migracoes/018_reservas.sql`
- `apps/api/src/banco/migracoes/019_busca_visual.sql`
- `apps/api/src/banco/migracoes/020_feed.sql`
- `apps/api/src/banco/migracoes/021_rewards.sql`
- `apps/api/src/rotas/rewards.ts`
- `apps/api/src/scripts/teste-render.ts`
- `apps/api/src/servicos/busca-visual.ts`
- `apps/api/src/servicos/descritor-visual.ts`
- `apps/api/src/servicos/feed.ts`
- `apps/api/src/servicos/reservas.ts`
- `apps/api/src/servicos/rewards.ts`
- `apps/api/src/servicos/video.ts`
- `apps/api/test/busca-visual.test.ts`
- `apps/api/test/feed.test.ts`
- `apps/api/test/reservas.test.ts`
- `apps/api/test/rewards.test.ts`
- `apps/ilook/app/(tabs)/feed.tsx`
- `apps/ilook/app/admin-feed.tsx`
- `apps/ilook/app/admin-rewards.tsx`
- `apps/ilook/app/busca-foto.tsx`
- `apps/ilook/app/lojista/feed.tsx`
- `apps/ilook/app/lojista/reservas.tsx`
- `apps/ilook/app/reservar.tsx`
- `apps/ilook/app/reservas.tsx`
- `apps/ilook/app/rewards.tsx`
- `apps/ilook/src/api/rewards.ts`
- `apps/ilook/src/buscaFoto.ts`
- `apps/ilook/src/componentes/AtalhoFoto.tsx`
- `apps/ilook/src/componentes/BeneficiosRewards.tsx`
- `apps/ilook/src/componentes/RecorteFoto.tsx`
- `apps/ilook/src/componentes/ResultadosFoto.tsx`
- `apps/ilook/src/feed/Compra.tsx`
- `apps/ilook/src/feed/Filme.tsx`
- `apps/ilook/src/feed/Social.tsx`
- `apps/ilook/src/feed/base.ts`
- `apps/ilook/src/recursos.tsx`
- `apps/ilook/src/reservas/BotaoReserva.tsx`
- `apps/ilook/src/reservas/ListaReservas.tsx`
- `apps/ilook/src/reservas/ui.tsx`
- `docs/busca-visual.md`
- `docs/custos-catalogo.md`
- `docs/estrategia-implementacao.md`
- `docs/feed.md`
- `docs/relatorio-estrategia.md`
- `docs/reservas.md`
- `docs/rewards.md`

### Arquivos modificados nesta implementação

- `.dockerignore`
- `apps/api/.env.example`
- `apps/api/Dockerfile`
- `apps/api/package-lock.json`
- `apps/api/package.json`
- `apps/api/src/app.ts`
- `apps/api/src/config.ts`
- `apps/api/src/servicos/assinaturas.ts`
- `apps/api/src/servicos/contas.ts`
- `apps/api/src/servicos/extras.ts`
- `apps/api/src/servicos/lojas.ts`
- `apps/api/src/servicos/pedidos.ts`
- `apps/api/src/servidor.ts`
- `apps/api/test/assinatura.test.ts`
- `apps/ilook/app.json`
- `apps/ilook/app/(tabs)/_layout.tsx`
- `apps/ilook/app/(tabs)/buscar.tsx`
- `apps/ilook/app/(tabs)/index.tsx`
- `apps/ilook/app/(tabs)/perfil.tsx`
- `apps/ilook/app/_layout.tsx`
- `apps/ilook/app/admin.tsx`
- `apps/ilook/app/checkout.tsx`
- `apps/ilook/app/lojista/index.tsx`
- `apps/ilook/app/notificacoes.tsx`
- `apps/ilook/app/produto/[id].tsx`
- `apps/ilook/package-lock.json`
- `apps/ilook/package.json`
- `apps/ilook/src/api/index.ts`
- `apps/ilook/src/api/tipos.ts`
- `apps/ilook/src/estado/carrinho.tsx`
