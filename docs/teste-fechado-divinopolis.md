# Teste fechado em Divinópolis • 12 pessoas por 14 dias

Este é um roteiro para executar após autorização. A contagem depende do Play Console de **cada aplicativo**. Não houve convite, upload ou abertura de faixa como parte deste plano.

## O que conta para o Google Play

A [regra do Google para novas contas pessoais](https://support.google.com/googleplay/android-developer/answer/14151465?hl=pt-br) alcança contas pessoais criadas depois de 13 de novembro de 2023. Quando aplicável, cada app precisa manter no mínimo 12 testadores inscritos em teste fechado durante os 14 dias consecutivos anteriores à solicitação de acesso à produção. Confirme o tipo da conta, a data e a exigência indicada no painel de cada app. A organização Expo `@ilook` não comprova o tipo de conta no Play Console.

O cronograma abaixo é uma proposta de qualidade. O Google pede continuidade da inscrição e informações sobre uso e feedback. O número de tarefas por dia é uma escolha do piloto. O final do roteiro não garante aprovação ou liberação automática.

| Aplicativo | Pacote Android | O que testar |
| --- | --- | --- |
| iLook Comprador | `com.ilook.app` | Compradores e lojistas, incluindo pedidos, reservas e catálogo |
| iLook Entregador | `com.ilook.entregador` | Cadastro, documentos de teste, ofertas, retirada, acompanhamento e ganhos |

- **APK de homologação.** O perfil EAS `preview` gera APK para instalação direta. Serve para ensaiar antes da rodada e não comprova inscrição na faixa fechada.
- **Faixa fechada no Google Play.** Envie um AAB assinado de cada app para a faixa fechada correspondente, somente após autorização. O [Google Play gera os APKs a partir do Android App Bundle](https://developer.android.com/guide/app-bundle?hl=pt-br). Os participantes devem aceitar o convite e instalar pela Play Store com a conta inscrita. Cada participante deve fazer isso separadamente para os dois apps.
- **Teste interno.** É uma faixa diferente. Quem já participa do teste interno daquele app precisa sair dele antes de aderir ao fechado, conforme a [orientação de configuração das faixas](https://support.google.com/googleplay/android-developer/answer/9845334?hl=pt-br). Se um APK direto conflitar com a assinatura da Play, use um dispositivo de teste limpo ou, com autorização do participante, remova apenas o APK de teste após preservar os registros necessários.

## Antes dos convites

1. **Impeça transações reais.** Confira em cada build o servidor HTTPS de homologação, o pacote e o número da versão. Os arquivos EAS atuais usam `production` para gerar AAB com ambiente de produção. Prepare e revise um perfil de distribuição para loja que gere AAB com variáveis de homologação. Não reutilize cegamente o perfil de produção. Confirme que os dois projetos apontam para a mesma API de testes, sem alterar as variáveis de produção. Uma versão ligada à homologação nunca deve ser promovida diretamente para produção.
2. **Isole os dados.** Use banco exclusivo, lojas cadastradas para o piloto, catálogo de peças autorizadas e identidades sintéticas por papel. Não use dados de clientes, CPF pessoal, endereço residencial, documento ou chave Pix dos participantes. As contas Google reais para inscrição ficam separadas da base de teste do iLook. Cada participante recebe acesso individual e restrito. Mantenha o suporte administrativo fora do grupo de testadores.
3. **Confira o servidor.** Valide `GET /pronto`, `GET /recursos` e a configuração de Divinópolis, MG. Revise área atendida, horários de operação, limites de pedidos e entregadores, lojas aprovadas e ativas, entregadores do piloto e autorização de localização. Confira o certificado de assinatura **do Google Play** nas restrições do Maps para cada pacote. Veja [o guia de homologação](../apps/api/docs/homologacao.md).
4. **Proteja a rodada financeira.** Exija `NODE_ENV=staging`, `SAQUES_PIX_HABILITADOS=0`, ausência de credenciais de Payouts, ambiente de transportadora sandbox e exclusivamente as integrações de teste aprovadas. Não habilite rotas de desenvolvimento. Faça uma verificação prévia com contas de teste do Mercado Pago. Se houver qualquer dúvida, interrompa antes de criar uma cobrança e marque os casos dependentes como bloqueados. Não abra o app bancário, não pague QR Pix, não informe cartão real, não emita etiqueta real e não confirme saque. Se a instalação de qualquer app pedir pagamento, interrompa a adesão e comunique o responsável.
5. **Prepare o local.** Defina pontos controlados e autorizados para loja e destino dentro da cobertura. Use um pacote sem valor. Combine horários, supervisão e consentimento de localização. Faça as interações com o aparelho parado, em espaço seguro. Interrompa o compartilhamento ao terminar. Se o participante não consentir, use o cenário de permissão negada e redistribua os demais casos.
6. **Confira os módulos.** Registre os valores efetivos de `ILOOK_RESERVAS`, `ILOOK_BUSCA_FOTO`, `ILOOK_FEED` e `ILOOK_REWARDS`. Recursos desativados precisam esconder as respectivas ações. Para testar um fluxo habilitado, utilize as instruções de [reservas](reservas.md), [busca visual](busca-visual.md), [Feed](feed.md) e [Rewards](rewards.md). Use uma peça com estoque por variação, outra com saldo total e uma com uma única unidade.

## Inscrições e continuidade

O responsável pelo Play Console executa os passos para cada pacote, seguindo as orientações de [teste fechado](https://support.google.com/googleplay/android-developer/answer/9845334?hl=pt-br) e [preparação da versão](https://support.google.com/googleplay/android-developer/answer/9859348?hl=pt-br).

1. Selecione o app existente. Em **Testar e lançar → Teste → Teste fechado**, abra a faixa escolhida e confira se o Brasil está incluído. Em **Testadores**, selecione uma lista de e-mails privada ou um Grupo do Google com as contas autorizadas. Informe um canal de feedback privado e salve.
2. Confirme política de privacidade, declarações, acesso para revisão, permissões necessárias, versão crescente, assinatura e ambiente. Após autorização, disponibilize a versão somente na faixa fechada. Aguarde a versão ficar disponível e copie o link de adesão exibido pelo Console. Não invente links nem os publique em redes sociais.
3. Distribua os dois links privadamente. Cada participante entra com a mesma conta Google autorizada na página e na Play Store, aceita cada teste, instala e confere a versão. Participar da lista ou receber o convite ainda não comprova adesão. Informe como sair voluntariamente e como relatar falhas. Não remunere inscrições ou avaliações.
4. Mantenha uma planilha privada de adesão com uma linha por participante **por pacote**. Use identificador T01 a T12, adesão confirmada em data e hora de Brasília, versão instalada, situação atual, interrupções e última conferência. Guarde os endereços de e-mail apenas na lista de acesso restrito. Registre separadamente o contador efetivo de cada painel.
5. Planeje o primeiro dia comum quando o 12º participante estiver inscrito nos dois apps. Se as adesões forem em datas diferentes, preserve os dois marcos reais. A cada dia confira a continuidade por pacote e mantenha a faixa ativa. Uma saída interrompe o prazo individual. Um substituto inicia seu próprio período. Se faltar o mínimo, adie a solicitação até o painel confirmar novamente a condição. O ideal é convidar suplentes voluntários desde o começo, se houver.

## Divisão de papéis

Forme quatro trios. Cada trio terá uma loja e um conjunto de produtos próprios para as disputas de estoque. Evite compartilhar senhas, mesmo entre colegas do mesmo trio. Alterne os papéis usando contas de teste individuais. A inscrição Google de cada pessoa permanece igual nos dois aplicativos.

| Trio | Pessoa A | Pessoa B | Pessoa C |
| --- | --- | --- | --- |
| 1 | T01 | T02 | T03 |
| 2 | T04 | T05 | T06 |
| 3 | T07 | T08 | T09 |
| 4 | T10 | T11 | T12 |

| Dias | Comprador no iLook | Lojista no iLook | Entregador no iLook Entregador |
| --- | --- | --- | --- |
| 1 a 4 | A | B | C |
| 5 a 8 | B | C | A |
| 9 a 12 | C | A | B |
| 13 e 14 | Repita o caso mais difícil | Valide a correção da loja | Valide a correção da entrega |

Cada pessoa deve experimentar os dois pacotes. Quem não estiver escalado para uma corrida deixa o modo online desligado. No começo de cada dia, confira o funcionamento da sessão e da versão instalada. Ao fim, registre o resultado de cada caso executado e uma observação concreta sobre a experiência. Não forneça acesso administrativo geral aos testadores.

## Roteiro de 14 dias

Qualquer menção a pagamento, assinatura, crédito ou venda abaixo significa um cenário isolado de homologação, sem dinheiro real. Somente o coordenador pode conduzir a autorização no ambiente de teste do provedor. Se o cenário depender de uma integração indisponível, anote o bloqueio e execute as demais tarefas. Não force estados diretamente no banco.

| Dia | Comprador | Lojista | Entregador | Resultado esperado |
| --- | --- | --- | --- | --- |
| 1 | Instalar ambos os apps, entrar e sair, selecionar Divinópolis | Conferir titularidade, horários e catálogo da loja do trio | Entrar e conferir estado online inicial | Duas adesões e versões confirmadas por pessoa. Dados de outra conta ficam inacessíveis após troca de sessão |
| 2 | Salvar favorito e conferir endereço do ponto de teste | Atualizar descrição e horário, conferir a vitrine | Abrir cadastro e documentos em conta de treinamento. Validar campos incorretos sem enviar documentos reais | Mensagens legíveis e perfil em análise sem acesso a corrida |
| 3 | Trocar tamanho e cor, confrontar preço e tentar exceder o saldo | Configurar estoque por opção e deixar uma peça com uma unidade | Negar GPS, tentar ficar online e retornar à tela | Sem pedido acima do saldo nem coleta de posição sem permissão |
| 4 | Solicitar reserva de uma peça e abrir Minhas reservas | Aprovar, marcar como pronta e validar QR na visita | Conferir avisos e verificar que a reserva não gera corrida | Código visto apenas pelo cliente, presença validada uma vez e peça devolvida ao encerrar sem compra |
| 5 | Duas contas disputam a última unidade em trios pareados. Cancelar a vencedora | Observar o saldo e tentar alterar estoque durante a retenção | Conferir que o cancelamento não gera crédito | Uma retenção, uma devolução e nenhum efeito na carteira |
| 6 | Reagendar. Em outro caso aguardar expiração sem aprovação | Conferir os dois históricos, lembretes e saldo após a rotina | Testar ativação voluntária de notificações, inclusive permissão negada | Horário antigo liberado, código anterior inválido, nenhuma baixa adicional |
| 7 | Pesquisar pela foto autorizada de uma peça e repetir com imagem sem correspondência | Conferir produto com foto atual e opção sem estoque | Testar entrada e saída do modo online em ponto autorizado | Busca mostra resultados pertinentes ou estado vazio. GPS para ao ficar offline sem corrida |
| 8 | Abrir Feed, pausar, salvar, abrir detalhes e adicionar opção ao carrinho | Salvar rascunho, publicar vídeo autorizado com produto e depois arquivar | Abrir e retornar do histórico de notificações | Vídeo só aparece publicado. Carrinho mantém opção e preço. Verificar pausa ao trocar de tela |
| 9 | Comparar retirada e entrega local. Com supervisão, iniciar um único pedido de teste | Conferir que só um pedido confirmado pelo servidor entra para separação | Ficar online dentro da região e observar o momento da oferta | Frete e total conferem com o pedido. Nenhuma aprovação só por voltar do checkout |
| 10 | Acompanhar o pedido e confirmar recebimento apenas no destino combinado | Aceitar, separar, marcar pronto e conferir código de retirada no encontro | Aceitar corrida, chegar à loja, validar retirada, chegar ao destino e validar entrega | Status consistentes nos dois apps. Localização deixa de ser exibida após a corrida. Nenhuma transferência |
| 11 | Conferir acompanhamento durante perda de rede e revogação de localização | Conferir quem ficou com a corrida após disputa entre dois entregadores | Dois trios coordenam a aceitação da mesma oferta. O vencedor interrompe o compartilhamento e conclui pelo fluxo permitido | Só um vencedor, sem posição exposta após revogação, sem entrega duplicada |
| 12 | Consultar extrato e cupom de teste após pedido elegível e testar uma conta sem benefício | Conferir campanha e desconto em loja participante, testar recusa e cancelamento em pedido separado | Conferir histórico, crédito único e saldo. Não solicitar saque | Pontos seguem campanha, cancelamento não gera benefício indevido, nenhuma saída de dinheiro |
| 13 | Repetir falha relatada, testar modo avião, letra ampliada e TalkBack | Atualizar a versão na mesma faixa se houver correção e repetir falha de catálogo | Reabrir o app durante corrida supervisionada e conferir retomada, mapa e estado | Nenhum pedido, reserva, aceite ou lançamento duplicado. Anotar tempos observados |
| 14 | Repassar o fluxo principal e enviar avaliação privada | Encerrar visitas e pedidos de teste, reconciliar saldo | Confirmar status offline, fim da localização e histórico final | Pendências registradas, evidências revisadas e adesões preservadas até confirmação do painel |

Para comparar desempenho, mantenha ao menos um Android de menor capacidade e um intermediário na rodada, se disponíveis. Anote o modelo genérico, a versão do Android, Wi-Fi ou rede móvel e o tempo entre toque e conteúdo utilizável. Repita três vezes abertura, Feed, busca visual e mapa. Registre mediana, maior tempo, erros e travamentos. Não atribua ao aparelho o atraso de um servidor que ficou inativo sem investigar.

## Evidências, falhas e interrupção

Use um registro por caso em canal privado, com acesso restrito aos responsáveis. Não guarde capturas no Git. O campo de resultado deve conter **aprovado**, **falhou**, **bloqueado** ou **não executado**. Registre a tentativa original e o reteste em linhas separadas.

| Campo | Preenchimento |
| --- | --- |
| Referência | Dia, horário de Brasília, código do participante, trio, papel e código do caso |
| Contexto | Pacote, versão e `versionCode`, Android, categoria do aparelho, rede e recursos ativos |
| Reprodução | Tela inicial, ações em ordem, resultado esperado, observado e duração |
| Evidência | Contagem ou saldo de teste antes e depois. Imagem recortada apenas se indispensável, com dados pessoais e códigos removidos |
| Tratamento | Gravidade, responsável, prazo, versão corrigida e resultado do reteste independente |

Não grave QR, PIN, tokens, e-mails, números de telefone, documentos, dados bancários, endereços, placas, mapas com localização precisa ou rostos. Pause qualquer gravação antes de abrir o provedor de pagamentos ou a tela de códigos. Substitua identificadores de pessoas e pedidos por referências do caso. Defina prazo de descarte antes da rodada, remova evidências brutas depois da triagem e mantenha apenas os registros necessários para correção e revisão.

- **Interromper imediatamente.** Qualquer indicação de produção, pagamento real, vazamento, acesso indevido entre lojas, localização após revogação, saldo negativo, duplicidade financeira ou entrega sem validação. Suspenda a tarefa afetada, deixe o entregador offline quando possível e avise o coordenador por canal privado. Não tente repetir a ocorrência com dados reais.
- **Bloquear a liberação.** Falha de login, compra, estoque, retirada, entrega ou encerramento, travamento recorrente, perda de dados ou botão essencial inacessível. Corrija na mesma faixa, registre a versão e repita com outra pessoa.
- **Acompanhar.** Problemas de texto, alinhamento ou desempenho sem bloqueio recebem responsável e prazo. Se impedirem a conclusão com acessibilidade, trate como bloqueio.

## Encerramento e decisão por aplicativo

- [ ] O Console de cada app confirma o requisito aplicável. Espere 14 dias completos desde a adesão necessária. A manhã do dia 14 pode ser cedo. Mantenha as inscrições até a confirmação do painel.
- [ ] As 12 pessoas testaram os dois aplicativos e relataram a experiência real. Registre cobertura por papel e por versão, sem inventar avaliações ou preencher casos bloqueados como sucesso.
- [ ] Cada fluxo crítico foi concluído em homologação e reproduzido por outro trio. Não há incidentes críticos nem bloqueadores em aberto. Não houve operação real.
- [ ] Estoque, pedidos, reservas e carteira de teste estão reconciliados. Revogações de GPS e isolamento entre contas foram verificados. As evidências foram revisadas e desidentificadas.
- [ ] A equipe registrou recrutamento, uso, feedback recebido, ajustes realizados, casos repetidos, riscos pendentes e motivos para considerar cada app pronto.
- [ ] Quando o Google liberar a opção, o titular poderá **solicitar acesso à produção** pelo Painel de cada app e responder com os resultados reais. Esta etapa exige decisão do titular. Publicar uma versão em produção é outra operação, sujeita a revisão própria e autorização explícita.
