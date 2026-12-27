# iLook • homologação operacional V3

20/12/2026 · Divinópolis · Revisão local na branch `missao/homologacao-divinopolis-20261214` sobre `d974f9a`. Havia mudanças locais anteriores. Nenhum push, deploy, contratação, cobrança real, transferência, saque, publicação ou build EAS foi executado.

**Decisão de lançamento — bloqueado.** A base local passou em 146 testes. O Render ainda não apresenta duas rotas desta revisão. Faltam autenticação Google real, Maps, comprovação financeira, ERP da loja, restauração externa e aparelhos. Não há percentual de prontidão sustentado por uma medição de campo.

## Resultado por componente

| Componente | Evidência disponível | O que impede a aprovação |
|---|---|---|
| iLook Comprador | Typecheck, exportações Android e web com URL de staging, tela de entrada web e certificado de upload EAS | Chave de Maps, OAuth, API atualizada, APK e aparelho |
| iLook Entregador | Mesmo conjunto de verificações e certificado próprio | Além das anteriores, GPS em segundo plano, notificações, entrega e carteira em campo |
| Painel de loja e administração | Build Vite com TypeScript, acesso público, importador e restrição da conciliação na API | Testar sessões reais de loja e administração, CORS e autorização em staging |
| Login Google | Google Auth em teste, três clientes conferidos, uma conta testadora e IDs públicos instalados na API local. Em ambos os apps web, o botão oficial apareceu. O seletor abriu no Entregador | Falta comprovar login vinculado com uma identidade real, configurar a API remota e testar em Android |
| Connect | Arquivos XLSX e CSV, estoque e recuperação de leitura exercitados localmente | Sem credenciais de filial, consulta oficial, escrita de pedidos ou sincronização com caixa real |
| Pagamentos e repasses | Testes locais e consulta externa parcial no sandbox | Pix recusado, sem captura de cartão ou mensalidade paga. Split, repasses e saques sem aprovação comercial |
| Render | Saúde e retornos HTTPS respondem. Dois contratos V3 ausentes | Publicação autorizada, migrações do servidor verificadas, backup e alerta reais |
| Android nativo | Chaves de upload do Comprador e Entregador geradas no EAS e SHA-1 distintos conferidos | Zero APKs e zero AABs. Sem emulador, SDK Android ou aparelho acessível nesta rodada |

## O que mudou e como foi verificado

**Autenticação.** A conta é criada pelo fluxo de cadastro do iLook. A associação ao Google exige sessão, senha atual e o mesmo e-mail verificado. O login não cria uma conta apenas por coincidência de e-mail. O backend usa a biblioteca oficial para validar o token, verifica emissor, destinatário, cliente autorizado quando presente, prazo e desafio de uso único. O desafio de vinculação pertence à sessão que o criou e expira em cinco minutos. O administrador não entra por este fluxo.

O teste usa um verificador substituto restrito a `NODE_ENV=test`. Cobriu várias sessões, reutilização simultânea do desafio, senha incorreta, expiração, revogação, senha redefinida, exclusão e restrição de administrador. A recuperação via Google exige identidade previamente vinculada. Faltam testar o seletor de conta real, o retorno em navegador e Android, dois celulares, recuperação de quem não vinculou Google e proteção adicional das contas privilegiadas.

**Experiência web.** Corrigidos o aviso oculto quando a API de opções falha e o carregamento indefinido se o script Google não ficar disponível. Foram abertas localmente as exportações finais. O comprador navegou de Início para Perfil e Entrar, e o entregador da apresentação para Entrar. Em 375 × 762, as três telas de acesso tiveram largura de documento de 375 px, sem transbordamento horizontal. Os dois apps mostraram a alternativa de e-mail e senha. A home exibiu falha de conexão na origem local com opção de tentar de novo. A causa específica no navegador não foi isolada. Confirmar origem web permitida, rede e disponibilidade da API antes de testar dados. Não foi feito login real, teste visual completo ou medição de quadros e bateria.

**Estoque e pedidos.** A edição ou troca de grade passa a respeitar os bloqueios de reservas e de pedidos ativos. Importação parcial não pode eliminar variações existentes. Busca seletiva por códigos na importação. Casos locais cobrem lojas cruzadas, estoque unitário, interrupção do checkout, avisos simultâneos e fora de ordem, expiração, cancelamento e estorno. A corrida com um caixa do mundo real permanece pendente.

**Pix.** O provedor devolveu 402 nas duas criações de teste. O código anterior confundia a recusa com erro temporário. Agora responde com mensagem específica, não inclui o corpo do provedor no log e trava o registro antes de alterar o estado. O teste reproduziu a recusa, retorno único do estoque, avisos repetidos, aprovação tardia com estorno idempotente no simulador e confirmação assinada antes de uma falha de transporte. A resposta local não cancela um pedido já aprovado. O reembolso real não foi exercitado neste ciclo.

**Conciliação.** Implementada a consulta administrativa `GET /admin/conciliacao/:numero`, com limite de consultas e comparação entre estado local e cobrança consultada, referência, moeda, valor, modalidade, recebedor quando disponível, estorno e contestação. A tela não movimenta valores. A ausência de recebedor gera aviso. Requer revisão humana. Conciliação de liquidação, tarifas, extrato bancário e saldos dos beneficiários ainda está pendente.

**Connect.** Leitura de XLSX restrita a uma aba visível com dados simples, prévia e mapeamento de colunas. Limite de arquivo de 2 MB e lotes de até mil produtos. Há verificações contra fórmulas, macros, referências externas, células mescladas, DTD e expansão excessiva. O CSV trata aspas, acentos e separadores. Testadas cor, tamanho, preço e saldo zero. A camada de leitura repete no máximo duas vezes após uma falha transitória, conserva o cursor, respeita cancelamento e rejeita outra filial. Respostas 401/403 e 429 sem prazo de espera interrompem a leitura. O transporte foi simulado. O código não publica saldos remotos nem autoriza vendas a partir de dados de demonstração.

A prioridade é Microvix, seguida de e-Millennium e SGA Soft. O uso efetivo pelas primeiras lojas não está confirmado. O [registro de integrações](INTEGRATION_STATUS.md) contém a minuta não enviada para solicitar homologação, documentação vigente, empresa, filial, depósitos, limites, custos e permissão inicial de leitura. Bling, Olist Tiny, Nuvemshop, Shopify e TOTVS Moda continuam previstos. Não há homologação de fornecedor.

## Ensaios no PostgreSQL

Foi usado um cluster PostgreSQL 18.7 local, persistente e isolado, apenas em loopback, com fsync ligado e dados sintéticos. Foram aplicadas 23 migrações. Cada lote teve mil códigos simples. Medições de uma execução, sem garantia de capacidade remota.

| Códigos | Caminho | Criar | Repetir | Atualizar | Registros únicos e corretos |
|---|---|---:|---:|---:|---:|
| 10.000 | Fastify inject, com validação HTTP local | 4,741 s | 7,191 s | 6,577 s | 10.000 |
| 50.000 | Serviço de importação, mesma loja, sem transporte HTTP | 23,188 s | 35,009 s | 32,090 s | 50.000 |

A chamada 31 retornou 429 no primeiro cenário. O limite foi preservado. A medição de 50 mil não comprova uma importação integral pelo navegador, concorrência de várias lojas, imagens ou grades extensas. O maior RSS entre as amostras ao fim de cada fase foi 228 MiB. Uma transação foi revertida e a cópia a frio foi aberta como outro banco. Foram reencontrados 60 mil registros corretos, sem reaplicar migrações. Uma tentativa preliminar do ensaio local não terminou. Os números são da repetição concluída. Houve também restauração separada com PGlite e leitura de dado sintético cifrado. Não houve cópia de banco de clientes.

## Evidência externa

**Google Auth Platform, 20/12/2026.** O painel confirmou a configuração, público externo e estado Testando. A lista de usuários de teste contém a conta autorizada. Antes de iniciar, a tabela de clientes estava vazia. Após criar os clientes Web Local, Comprador Android e Entregador Android, conferi os três nomes associados a três IDs distintos do mesmo projeto. Cada registro Android usa seu pacote e SHA-1 de upload do EAS. O cliente web está limitado às origens locais cadastradas. Nenhum segredo OAuth foi importado. O `apps/api/.env` protegido pelo Git recebeu apenas as duas variáveis com os três identificadores públicos. O Render permaneceu inalterado.

**Ensaio em memória com os IDs emitidos.** O backend carregou 23 migrações. `/google/opcoes` indicou web e Android habilitados, o preflight permitido retornou 204, a origem de controle ficou bloqueada e `/google/desafio` retornou 200 com desafios distintos. A tentativa de vincular sem sessão e o token inválido receberam 403. Nos dois apps web, o Google Identity Services carregou o botão oficial. No Comprador, cancelar retornou ao login e a recuperação exigiu a nova senha. No Entregador, o Google apresentou o nome iLook Homologação e pediu nome, foto e e-mail. A abertura do consentimento não equivale à criação de sessão. Ver `resultado-v3/google-opcoes-configurado.json` e `resultado-v3/google-web-local.jsonl`.

**Retomada de 20/12/2026.** O console confirmou que o projeto reservado ao iLook estava sem vínculo de faturamento e a renomeação foi salva. A segunda consulta ao Render repetiu o resultado de 3 em 5 verificações, com 42,372 s no primeiro GET de saúde. Ver `resultado-v3/monitor-google-antes.json`. A verificação isolada de CORS e a resposta segura sem os IDs ficam em `resultado-v3/google-opcoes-desligado.json`. O código está preparado para configurar os IDs, sem necessidade de incluir segredo OAuth no aplicativo.

- **Expo.** A revisão automática bloqueou a configuração inicial por envolver credenciais persistentes. Após autorização específica do titular, o CLI ofereceu gerar chave ausente para cada projeto. As sessões que ficaram paradas foram encerradas. A retomada confirmou `Created keystore` com saída 0 nos dois projetos. O menu de credenciais confirmou pacote e impressão pública de cada certificado. Nenhuma chave anterior foi substituída ou exportada.
- **Render.** Em `https://ilook-api-staging.onrender.com`, o monitor obteve 200 em `/pronto` com `ok=true` em 23,082 s, 200 em ambos os retornos de navegador e 404 em `/recursos` e `/google/opcoes`. As cinco respostas tiveram HSTS e no-store, sem liberar a origem externa usada na verificação. O monitor saiu com código 1 como previsto para versão incompleta. O 200 de saúde não comprova migração 022, disponibilidade permanente ou prontidão de pagamento. Não foi confirmada a configuração remota do CORS para uma origem legítima.
- **Mercado Pago.** O provedor confirmou vendedor de teste brasileiro. Os dois pedidos Pix de sandbox retornaram 402. Os registros no painel de teste mostraram `failed / high_risk` nas duas tentativas. Não houve Pix aprovado, cancelado ou estornado neste ensaio. Revisar com o suporte a recusa usando os registros do painel e o [procedimento oficial de Pix](https://www.mercadopago.com.br/developers/pt/docs/checkout-api-orders/integration-test/pix). Não automatizar novas tentativas diante da recusa. Uma preferência de cartão à vista foi criada sem captura. A mensalidade Essencial foi criada pendente, consultada e cancelada sem autorização de cartão. São evidências parciais. Não houve comprovação de fatura paga, captura parcelada, chargeback, novo webhook externo ou liquidação.
- **Marketplace.** O titular informou conta pessoal. Confirmar com o Mercado Pago a titularidade e o modelo comercial antes de ativar produção. Os [pré-requisitos oficiais do split](https://www.mercadopago.com.br/developers/pt/docs/split-payments/split-1-1/prerequisites) incluem vendedor com KYC 6 e OAuth dos participantes. A modalidade 1:N é condicionada a atendimento comercial para carteira assessorada. Não assumir que split atende a liberação só após entrega. Confirmar o contrato de Payouts para cada beneficiário e a elegibilidade de lojista, afiliado e entregador. Sem ativação ou teste de transferência.

## Testes, arquivos e segurança

| Grupo | Aprovados | Registro local em v3-evidencias |
|---|---:|---|
| API, incluindo regressões e contratos | 117 | api-entrega-v3.log |
| Regras compartilhadas | 24 | shared-v3.log |
| Importação no painel | 3 | planilha.txt |
| Sessão do cliente com transporte simulado | 1 | sessao-mobile-v3.log |
| Restauração local PGlite | 1 | restauracao-local-v3.log |
| **Total de testes automatizados** | **146** | **Sem falhas na rodada final** |

A base repetida foi de 110 testes de API e 24 compartilhados. Não se somam à contagem os testes já executados em rodadas anteriores. Uma falha inicial de comparação de metadado opcional do Mercado Pago e uma referência incorreta ao sinal de cancelamento do Connect foram corrigidas antes da execução final. O typecheck passou em API, Comprador e Entregador. O build do painel incluiu a verificação de tipos. As quatro exportações Metro e o painel contêm o endereço de staging. A verificação limitada de padrões nesses artefatos não acusou os formatos examinados de token, chave Google ou chave privada. Não comprova ausência universal de segredos.

Registros complementares fora do repositório em `v3-evidencias` incluem `pg-v3.txt`, `monitor-v3.json`, `mp-sandbox-verificado.log`, `assinaturas-android.txt`, `alteracoes-v3.csv`, `painel-staging-final.log`, arquivos de typecheck, exportações e as quatro auditorias npm. A pasta de trabalho contém bancos e ferramentas de ensaio e deve permanecer privada. A comparação de arquivos se refere à linha de base local, não a todo o histórico Git.

Arquivos principais modificados em `apps/api` incluem configuração e rotas, cliente Mercado Pago, mapas, serviços de contas, Google, pedidos, lojas e conciliação, contrato Connect, migração e testes. Nos apps foram alteradas as entradas, perfis, sessão e componente compartilhado de identidade Google. No painel foram alterados Admin, Importar e o leitor XLSX. Em shared foi ajustada a importação. Confira também manifestos das dependências, arquivos de lock, `apps/api/.env.example` e `scripts/verificar-staging.mjs`.

Revisão defensiva orientada por [OWASP ASVS](https://owasp.org/www-project-application-security-verification-standard/), [MASVS](https://mas.owasp.org/MASVS/) e [API Security](https://owasp.org/www-project-api-security/). Abrangeu segregação de lojas, autorização administrativa, validação de sessão, proteção de dados nos erros, integridade de preço e estoque, planilhas, falhas HTTP de Maps, notificações financeiras e restauração local. As consultas npm de API, painel e dois apps retornaram zero vulnerabilidades conhecidas nas dependências examinadas. Faltam controles nativos em aparelho, auditoria de infraestrutura publicada, revisão de privacidade e retenção de GPS, exclusão e atendimento ao titular. Não constitui certificação de segurança ou conformidade LGPD.

## Condições para liberar o piloto

1. Concluir a [revisão de privacidade](docs/google-privacidade-homologacao.md). Comprovar vínculo e revogação na web e nos dois celulares. Não duplicar os clientes OAuth já configurados. A dependência de faturamento do Maps exige uma decisão separada.
2. Confirmar validade e recuperação do PostgreSQL de staging, inventário de migrações e configuração de alertas. Autorizar separadamente o envio ao GitHub e a implantação. Exigir as cinco rotas corretas, CORS restrito e recuperação demonstrada. Ver [configuração, custos, riscos e rollback](docs/operacao-v3.md).
3. Demonstrar no sandbox Pix, cartão, política de parcelas, cobrança periódica, cancelamento, estorno, contestação e aviso assinado sem duplicidade. Conciliar com o recebedor correto. Bloquear movimentos reais até comprovar elegibilidade e controles de repasse.
4. Validar um ERP autorizado com dados sintéticos em duas filiais. Comparar preço, grade e saldo, incluindo venda física da última unidade, reconexão e cancelamento. Resolver toda divergência de saldo e proibir vendas concorrentes sem reserva garantida.
5. Executar o [roteiro de aparelhos e navegador](docs/roteiro-dispositivos-v3.md), validar GPS, notificações, rotas, estabilidade, busca visual por categoria, vídeo e consumo de recursos. Validar Melhor Envio em sandbox caso o canal nacional seja liberado. Não prometer entrega expressa sem medição operacional.
6. Exigir zero falhas críticas de autorização, pagamento, estoque e privacidade. Revisar a [publicação na Google Play](docs/google-play-divinopolis.md) e registrar os [testes fechados](docs/teste-fechado-divinopolis.md) por aplicativo. Business, afiliados, vitrines, CRM, SaaS, IA e expansão da fidelização continuam depois da aprovação do núcleo comercial.
