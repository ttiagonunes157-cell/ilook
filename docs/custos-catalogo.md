# Custos mensais do catálogo e do Feed

Estimativa de planejamento em dólares, consultada em 13/12/2026. Nenhum serviço foi contratado ou ativado. O número de usuários sozinho não prevê pico de tráfego, quantidade de ofertas ou gasto real.

## Piloto local e homologação

Na máquina de desenvolvimento, PGlite em memória, Sharp, FFmpeg e o app não exigem contratação adicional. No Render, o piloto pode ficar em US$ 0 somente dentro da franquia e enquanto a base gratuita estiver disponível. O [Render Free](https://render.com/docs/free) tem banco de 1 GB que expira após 30 dias e serviço web que pode dormir após 15 minutos sem acesso. Durante a suspensão, a execução de lembretes e liberação de estoque pode atrasar. Conferir a data de expiração no painel. A rotina reinicia com a API. Esse ambiente serve para ensaios curtos.

A implementação inicial grava até 256 MiB de filmes no PostgreSQL, fora as capas e os demais dados. A consulta visual processa na CPU e descarta a imagem enviada. Para conferir o uso do banco, medir `pg_database_size(current_database())`, `pg_total_relation_size('feed_midia')` e `sum(tamanho)` em `feed_videos`. Também observar a memória durante uma conversão e a latência das rotas de compra. Não liberar envio amplo em uma instância pequena sem esses testes.

O vídeo pesa mais no tráfego. Uma média hipotética de 1 megabit por segundo por 12 minutos equivale a cerca de 90 MB por pessoa. Mil pessoas já usariam 90 GB de vídeo. Somando 20 GB das outras rotas, seriam 110 GB. Com 5 GB de franquia e US$ 0,15 por GB adicional, o excedente isolado seria de US$ 15,75 se o faturamento extra estiver habilitado. Sem possibilidade de cobrança, há risco de suspensão. Veja [tráfego do Render](https://render.com/docs/outbound-bandwidth).

## Cenário de expansão com distribuição de vídeo separada

Este cenário exige uma etapa de engenharia e aprovação futura. Considera [infraestrutura Render](https://render.com/pricing) com plano de equipe Pro de US$ 25, 25 GB de [saída pública incluída](https://render.com/docs/outbound-bandwidth) e [Cloudflare Stream](https://developers.cloudflare.com/stream/pricing/) como referência para mídia. Não há integração ativa com esse provedor. Os planos de computação são exemplos para orçamento e precisam de teste de carga.

| Parcela mensal em US$ | 1.000 ativos | 10.000 ativos | 100.000 ativos |
| --- | ---: | ---: | ---: |
| Plano de equipe | 25,00 | 25,00 | 25,00 |
| API e processamento local de imagens | 25,00 | 85,00 | 175,00 |
| PostgreSQL, computação | 19,00 | 40,00 | 100,00 |
| PostgreSQL, dados e fotos, 5 / 20 / 100 GB | 1,50 | 6,00 | 30,00 |
| Inferência de IA externa | 0,00 | 0,00 | 0,00 |
| Codificação de vídeo, incluída na referência | 0,00 | 0,00 | 0,00 |
| Armazenamento de vídeo | 5,00 | 5,00 | 50,00 |
| Vídeo entregue, incluindo tráfego | 12,00 | 120,00 | 1.200,00 |
| Saída da API acima da franquia | 0,00 | 26,25 | 296,25 |
| **Total mensal projetado** | **87,50** | **307,25** | **1.876,25** |

Premissas de cálculo

- Quatro buscas por pessoa por mês. O [modelo de busca por imagem](busca-visual.md) detalha 4.000, 40.000 e 400.000 buscas. O processamento do descritor está na computação da API. Não há vetorização externa nem custo de retenção de fotos de consulta.
- Considerei 20 MB por usuário para todas as respostas sem vídeo, incluindo fotos, resultados de busca e operações do app. Saída mensal de 20, 200 e 2.000 GB. Desconto a franquia de 25 GB uma vez e aplico US$ 0,15 por GB excedente. O disco de Postgres foi estimado em US$ 0,30 por GB.
- Considerei um catálogo retido de 100, 1.000 e 10.000 minutos. O armazenamento é cobrado em blocos de mil minutos a US$ 5. O consumo projetado é de 12 minutos entregues por pessoa, incluindo carregamento antecipado. A referência de entrega custa US$ 1 por mil minutos. A cada minuto médio adicional por pessoa, some respectivamente US$ 1, US$ 10 e US$ 100 por mês.
- Converter esses valores em reais exige o câmbio e os tributos efetivos da fatura. São valores de infraestrutura. Não incluem custos de pessoal, curadoria, moderação, contingência, mapas, pagamentos, logística, builds, backups externos, incentivos e descontos comerciais. O custo dos benefícios depende dos resgates e do valor patrocinado. Cashback desativado.
- Antes de ampliar, confirmar volume de armazenamento com dados fictícios representativos e medir consultas, pico simultâneo e tráfego com cache frio e quente. Definir alertas e limites de custo no provedor antes de qualquer volume pago.
