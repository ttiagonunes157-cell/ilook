# Registro de integrações e dependências

**Atualização V3.** A importação XLSX e CSV e a retomada de páginas de leitura foram exercitadas localmente. A Linx ainda precisa fornecer o ambiente da loja. Os certificados Android estão no EAS. [Situação V3](HOMOLOGACAO_V3.md) e [configuração pendente](docs/operacao-v3.md).

## Conectores de comércio

O proprietário confirmou pesquisa de oferta local em Divinópolis. Nenhum sistema foi confirmado pelas primeiras lojas. Ordem de investigação Microvix, e-Millennium e SGA Soft. Os outros são candidatos nacionais. Antes do primeiro acesso, a loja deve confirmar seu direito de integração, versão, habilitação e escopo de homologação. Não enviar credenciais, XML bruto com identificação ou dados de clientes pelo chat.

| Sistema | Evidência primária ou de parceiro | Trabalho feito e critério de avanço |
|---|---|---|
| [Linx Microvix](https://share.linx.com.br/download/attachments/168641333/Especifica%C3%A7%C3%A3o%20Web%20Service%20de%20Sa%C3%ADda%20Padr%C3%A3o%20-%20v246.pdf?api=v2&modificationDate=1770225104583&version=1#page=42) | Web Service de saída padrão v246, especialmente pp. 42–43. [Acesso de teste](https://share.linx.com.br/download/attachments/168641333/Especifica%C3%A7%C3%A3o%20Web%20Service%20de%20Sa%C3%ADda%20Padr%C3%A3o%20-%20v246.pdf?api=v2&modificationDate=1770225104583&version=1#page=10) depende do fornecedor. | Adaptador de leitura de campos sintéticos testado, sem transporte. Validar com portal de teste e filial autorizados. Conferir se há habilitação independente para escrita de pedidos. |
| [Linx e-Millennium](https://share.linx.com.br/pages/viewpage.action?pageId=429449224) | Configuração de SKUs na vitrine pode impedir retorno do saldo. | Testar duas vitrines, SKU incluído e excluído. Não interpretar omissão como baixa ou reposição. Confirmar endereço da instância, versão e escopo. |
| [SGA Soft na Tray](https://new.appstore.tray.com.br/appstore/application/appstore/detail/2889) | Indício de integração comercial com e-commerce. A listagem não demonstra acesso aberto. | Pedir leiaute de exportação, API de estoque e retorno, homologação e licença ao fornecedor. Até lá preservar CSV/Excel. |
| [Bling](https://developer.bling.com.br/bling-api) | Autorização de aplicativo e [limites da conta](https://developer.bling.com.br/limites). | Coordenar a fila por conta com outras integrações. A documentação consultada informa 3 requisições por segundo e 120 mil ao dia. Validar limites contratados. |
| [Olist Tiny](https://ajuda-solucoes.olist.com/hubs-e-plataformas-via-api/aplicativos-api-v3-configuracoes-e-utilizacao) | Aplicativo API V3 e permissões. | Confirmar planos, autorização, depósitos e atualização de pedidos. |
| [Nuvemshop](https://dev.nuvemshop.com.br/docs/erp-guide/catalog/products) | Produtos, variantes e [locais](https://dev.nuvemshop.com.br/en/docs/developer-tools/erp-guide/locations). | Vincular variante e local ao ID da loja. Testar desinstalação e estoque desatualizado. |
| [Shopify](https://shopify.dev/docs/api/admin-graphql/2026-07/enums/WebhookSubscriptionTopic) | Tópicos de estoque na GraphQL Admin API. | Fixar versão suportada antes de integrar, mapear InventoryItem e Location. Comparar snapshot com eventos atrasados. |
| [TOTVS Moda](https://centraldeatendimento.totvs.com/hc/pt-br/articles/56865997328403-Varejo-Moda-INT-API-s-utilizadas-para-integra%C3%A7%C3%A3o-por-API-V2-no-sistema-TOTVS-Moda) | [Transição de SOAP para API V2](https://centraldeatendimento.totvs.com/hc/pt-br/articles/41521142309911-Converg%C3%AAncia-WebService-SOAP-do-TOTVS-MODA-ERP). | Priorizar V2. Confirmar licenciamento, versão e autorização do ambiente do cliente. |

O registro em apps/api/src/connect/catalogo.ts define origem, leitor paginado, posição e revisão. Não é uma lista de conexões ativas. Somente Microvix possui adaptador de normalização. Os demais compartilham contrato e requisitos. Nenhuma chamada de rede, rota pública, sincronização, despesa, alteração de catálogo ou credencial ERP neste ciclo.

## Microvix • protocolo de homologação

1. Solicitar portal de teste, escopo de saída, CNPJ e empresa de homologação, liberação dos métodos e vigência. Guardar as credenciais no cofre do backend de teste. Restringir destino ao serviço HTTPS confirmado pela Linx.
2. Obter amostras sanitizadas de LinxProdutos, LinxProdutosDetalhes, LinxProdutosCodBar e LinxProdutosDepositos. Cruzar ID da empresa e portal com cadastro previamente autorizado no servidor. O campo de custo, o documento e dados fiscais não entram na projeção de catálogo.
3. Ler códigos e revisões BIGINT como texto. Para detalhes com retornar_saldo_zero=1, a v246 informa limite de 10 mil por página e preservação apenas dos filtros timestamp e cnpjEmp. Checar empresa também na resposta. Não somar depósitos com o consolidado. A captura por período não prova que o produto omitido ficou sem saldo.
4. Antes de gravar o cursor, validar a página inteira, deduplicar por origem, SKU e versão e resolver empates na fronteira. Tratar revisão conflitante em quarentena. Usar XML sem DTD/entidades externas, limite de bytes, tempo, profundidade, quantidade de linhas e retentativas, recuo em 429/5xx. Não seguir redirecionamentos com credenciais. Interromper em revogação.
5. Rodar somente leitura em paralelo ao ERP e comparar saldo, promoções, código de barras, fotos autorizadas e grades com duas filiais. A aprovação exige diferenças explicadas e capacidade de interromper, reconciliar e desconectar. Só então testar criação, cancelamento e compensação de pedido no canal de entrada autorizado.

**Minuta para a Linx, não enviada.** Somos o iLook, marketplace de moda em preparação para piloto em Divinópolis. Solicitamos documentação vigente e acesso de homologação para consultar catálogo, variações, mídia, preços, depósitos e saldos por empresa no Microvix. Precisamos conhecer o fluxo autorizado de envio e cancelamento de pedidos, garantias de reserva, paginação incremental, validade do ambiente, licenças e custos. A consulta não constitui contratação.

## Outros serviços

- [Mercado Pago](PAYMENT_AUDIT.md) com identificação separada de sandbox, teste público e produção.
- Melhor Envio tem fluxo OAuth próprio, diferente de Google e Mercado Pago. Testes locais não substituem cotação, compra e cancelamento de etiqueta em sandbox.
- Google Maps, Expo Push e GPS dependem de chaves por pacote, certificado e dispositivo. Login Google não usa chave de Maps. Ver [segurança](SECURITY_AUDIT.md).
- Render. No workspace consultado, ilook-api-staging Docker Free e ilook-staging-db PostgreSQL 18 estão na Virgínia. O plano de retenção e recuperação do banco precisa ser verificado. Não há serviço de produção identificado ali.
