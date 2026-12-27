# Estoque, planilhas e grade

## Hoje

Produtos pertencem a uma loja. Há código único sem distinção de caixa por loja, opções em texto e quantidade total ou por opção em JSONB. A reserva reduz o saldo vendável. Pedidos e expiração devem liberar exatamente as unidades correspondentes. Não descontar outra vez uma reserva já refletida no saldo.

O painel aceita CSV, TSV e colagem do Excel. O upload binário de XLS e XLSX continua ausente. Usar o modelo em Importar produtos. A primeira linha deve indicar Código, Nome, Preço, Descrição, Tamanhos e Estoque. Repetir o mesmo código, nome e preço para P, M e G, inclusive para G com zero. Um SKU distinto permanece separado mesmo com o mesmo nome e preço. Ao alterar só o preço, enviar Código, Nome e Preço sem a coluna de estoque. O painel preserva colunas ausentes e a API protege estoque controlado inclusive para o formato antigo. Não usar um número total para substituir uma grade. A mudança do modo de controle exige edição individual.

Validação na prévia e novamente na escrita. Caracteres fora do contrato, duplicidades ambíguas e quantidades inválidas geram erro. A prévia não bloqueia a loja. A gravação é transacional por lote com trava dos produtos e proteção de reservas. As linhas válidas podem ser aplicadas mesmo se houver linhas inválidas. Corrigir e reenviar erros pelo código. Sem reversão automática entre lotes. O servidor limita 1.000 itens e 1 MB de corpo por chamada. Usar lotes menores para descrições longas. Antes de importar saldo completo em operação, conciliar vendas efetuadas desde a exportação. Não há garantia de versão para um snapshot manual antigo.

## Próximo modelo compatível

| Dado | Invariante |
|---|---|
| Produto e variante | Produto concentra descrição e mídia. Variante terá ID, cor, tamanho, SKU e código de barras, com mapeamento único por origem |
| Local | Empresa, filial e depósito separados. Nunca usar apenas o código de um item para identificar sua loja |
| Livro de movimentos | Reserva, baixa, ajuste, venda física, trânsito, avaria e retorno com origem, motivo, autor e chave idempotente. Não alterar retroativamente eventos conciliados |
| Disponível | Partir do físico descontando apenas reservas e compromissos ainda não refletidos, indisponibilidade, danos e segurança. Trânsito não é oferta. Evitar dupla dedução de saldos já líquidos |
| Sincronização | Um responsável pelo saldo por loja. Travar em ordem estável e confirmar versão na mesma transação. Rejeitar evento antigo. Reconciliar antes de retomar após falha ou autorização vencida |

Migração futura aditiva. Criar projeção paralela, popular por lote, verificar equivalência, isolar estoque ambíguo, comparar consultas e só então trocar a leitura por loja. Manter a leitura anterior até ensaio de restauração. Se o ERP não reservar atomicamente, confirmar disponibilidade antes de cobrar, usar margem de segurança, suspender vendas com sincronização atrasada e prever compensação. Nada disso equivale a integração já homologada.
