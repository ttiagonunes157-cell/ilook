# Desempenho • ambiente local

API real por injeção de requisições. Uma loja sintética, 10 lotes de 1.000 por etapa, sem trânsito HTTP, fotos, ERP, replicação ou outras lojas. Ao fim de cada etapa, o teste consultou contagem total, códigos distintos, preço e quantidade. Dados observados no processo Node, sem isolamento de CPU. O RSS é uma amostra ao fim de cada etapa e não o máximo.

| Operação | Tempo do ensaio final | RSS | Linhas com preço e saldo corretos | Códigos distintos |
|---|---:|---:|---:|---:|
| Criar | 3.474 ms | 526 MiB | 10.000 | 10.000 |
| Repetir | 5.083 ms | 557 MiB | 10.000 | 10.000 |
| Atualizar preços | 4.444 ms | 557 MiB | 10.000 | 10.000 |

A primeira medição levou 6.586, 9.284 e 9.493 ms com outras condições de carga. Não inferir ganho de velocidade. Repetir faz UPDATE, sem criar linhas adicionais. Não há idempotência garantida de uma edição manual desatualizada depois de uma venda concorrente. As 30 requisições de escrita consomem a cota atual de importação por conta em dez minutos. A prévia também consome cota. Não há garantia de que o fluxo interativo suporte as três etapas nessa janela.

Risco para catálogos maiores. Cada lote ainda carrega os códigos de toda a loja e cada item custa uma instrução SQL. Antes de ampliar, medir no PostgreSQL com latência real, comparar consulta por códigos do lote e inserção por conjunto, acompanhar RSS, CPU, vazão, locks, erros e fila. O processo local contém o motor embutido e não é comparável à memória da API com PostgreSQL separado.

Histórico anterior de 670 leituras locais, zero erros, p95 de 916 ms na onda de 500. Também é um ensaio local. Cenários de 100, 1.000 e 10.000 lojas, 50 mil variantes, mídia e centenas de milhares de produtos não foram demonstrados. Cenários de custo em [Feed](docs/feed.md) e [catálogo](docs/custos-catalogo.md).
