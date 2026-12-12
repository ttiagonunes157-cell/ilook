# Pesquisa de mapas e verificação de identidade

Consulta realizada em 12 de dezembro de 2026. Preços e limites são os publicados nas páginas consultadas e podem mudar. Antes de ativar cobrança, confira o calculador e habilite limites de orçamento.

## Mapas e rotas

| Opção | Vantagens | Limites / custos publicados | Avaliação para o iLook |
|---|---|---|---|
| Google Maps Platform | SDK de mapas nativo já usado por `react-native-maps`; Routes API, Geocoding e ampla cobertura. O modo `TWO_WHEELER` cobre o Brasil e distingue moto de bicicleta. | Faturamento por SKU. Routes Essentials mostra 10 mil eventos gratuitos/mês e US$ 5 por mil após a franquia base. Rota para moto usa SKU Enterprise: 1 mil eventos gratuitos e US$ 15 por mil no primeiro nível pago. Maps SDK e chave de API exigem configuração e novo build nativo. | Recomendado para o piloto porque o backend já integra Routes e o app já desenha mapas nativos. Restringir chaves por pacote/assinatura, definir cotas diárias e limitar chamadas por entrega. |
| Mapbox | Directions suporta carro, bicicleta e caminhada; até 100 mil chamadas mensais gratuitas para Directions no plano público consultado, depois US$ 2 por mil na próxima faixa. | Preço por produto e uso; mapa/tiles, geocodificação, navegação e SDK têm contadores próprios. Trocar o SDK nativo atual requer integração e builds próprios. A tabela consultada descreve driving/walking/cycling; não use perfil de carro como rota específica de moto. | Alternativa para cotar após conhecer volume. A franquia de Directions é atraente, mas exige trocar e homologar mapa nativo e validar o perfil necessário para motocicleta. |

O iLook calcula polilinha, distância e duração no servidor com pontos reais; sem coordenadas recentes ou fornecedor configurado, não apresenta ETA inventada. A atualização de rota ocorre a cada 30 segundos na tela ativa. A navegação externa continua disponível. O app deve tratar rotas como sugestão: o Google informa que rotas de bicicleta e duas rodas estão em beta e podem omitir vias adequadas; o app exibe aviso para conferir a sinalização.

### Fontes oficiais de mapas

- [Google Maps Platform — tabela de preços](https://developers.google.com/maps/billing-and-pricing/pricing)
- [Google Routes — uso, cobrança e limites](https://developers.google.com/maps/documentation/routes/usage-and-billing)
- [Google Routes — rota para veículos de duas rodas](https://developers.google.com/maps/documentation/routes/route_two_wheel?hl=pt-br)
- [Google Routes — países compatíveis com duas rodas](https://developers.google.com/maps/documentation/javascript/routes/coverage-two-wheeled?hl=pt-br)
- [Mapbox — preços públicos](https://www.mapbox.com/pricing)
- [Mapbox Directions API](https://docs.mapbox.com/api/navigation/directions/)

## Identidade e documentos

| Fornecedor | O que a documentação pública informa | Pendências para contratar |
|---|---|---|
| SERPRO Datavalid | Validação cadastral contra fontes governamentais, leitura/validação do QR Code da CNH, comparação facial e prova de vida. Há ambiente de demonstração com dados fictícios para protótipo. | Contratação, credenciais e requisitos de integração. A documentação também indica contratação de GCC credenciada pela SENATRAN para os fluxos biométricos pertinentes. Validar base legal, transparência, minimização e retenção com jurídico/privacidade. |
| idwall | Validação e extração de documentos, comparação da selfie com documento, liveness e validações cadastrais, com opções para compor fluxos e integrar por API/SDK. | A página pública não fixa preço; solicitar proposta, documentação do produto e SLAs. Conferir escopo de webhook, residência/transferência de dados, retenção, suboperadores, suporte a CNH e procedimento de revisão humana. |

O backend já exige idade mínima de 18 anos, recebe documentos cifrados e aguarda decisão humana. Foi criado um contrato interno `ProvedorIdentidade`, com adapter MANUAL. Nenhum fornecedor automático está ligado: sem contrato e chaves, um retorno não pode aprovar cadastro. A fila humana segue como autoridade e a biometria não é duplicada ou transmitida a terceiro nesta implementação.

### Fontes oficiais de identidade

- [SERPRO Datavalid — documentação](https://apicenter.estaleiro.serpro.gov.br/documentacao/datavalid/)
- [SERPRO Datavalid — fluxos e funcionalidades](https://apicenter.estaleiro.serpro.gov.br/documentacao/datavalid/fluxos_funcionalidades/)
- [SERPRO Datavalid — endpoints e contratação](https://apicenter.estaleiro.serpro.gov.br/documentacao/datavalid/endpoints/)
- [idwall — validação de documentos](https://idwall.com.br/pt-BR/casos-de-uso/validacao-de-documentos/)
- [idwall — verificação biométrica](https://idwall.com.br/pt-BR/casos-de-uso/verificacao-biometrica/)
- [idwall — documentação para integrações](https://idwall.readme.io/)

## Mercado Pago Payouts

O saque real segue fechado por padrão e o servidor só instancia o cliente de Payouts em produção, com credenciais específicas e URL HTTPS de notificação. O endpoint valida assinatura e confirma o resultado por consulta autenticada ao provedor antes de liquidar o livro-razão. Os testes usam Payouts falsos. Access Token comum não substitui as chaves assimétricas de assinatura e os requisitos de habilitação do produto.

- [Mercado Pago — credenciais de Payouts](https://www.mercadopago.com.br/developers/pt/docs/payouts/resources/credentials)
- [Mercado Pago — dados da integração Payouts](https://www.mercadopago.com.br/developers/pt/docs/payouts/resources/application-details)

## Operação e conformidade

O admin cadastra uma área circular por município, modalidades, limites de entregadores e pedidos, fuso e janela diária por dia. A abertura exige que o responsável identifique a revisão jurídica externa. Esse campo é uma declaração auditada, não um parecer emitido pelo iLook. Regiões com polígonos, feriados e regras legais específicas por modalidade continuam para uma etapa posterior; validar cada cidade com profissionais responsáveis antes de abrir a operação.

